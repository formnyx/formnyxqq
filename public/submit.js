// Keep the attempt in memory while this page is open. Native HTML remains the fallback.
(() => {
  const form = document.querySelector("main form");
  if (!form || !window.fetch || !window.AbortController || !crypto.randomUUID)
    return;
  const submit = form.querySelector("button");
  const cancel = document.getElementById("stop");
  const status = document.getElementById("result");
  const nonce = document.querySelector('input[name="_form_nonce"]');
  const originalLabel = submit.textContent;
  const endpoint = form.getAttribute("action");
  let pending,
    previous,
    saved = false,
    next = 0;
  const say = (text) => (status.textContent = text);
  const wait = (ms, signal) =>
    new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
  cancel.onclick = () => pending?.abort();
  window.addEventListener("beforeunload", (e) => {
    if (previous && !saved) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pending?.abort();
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (pending || saved) return;
    if (Date.now() < next) {
      say(
        "Please wait " +
          Math.ceil((next - Date.now()) / 1000) +
          " seconds before retrying.",
      );
      return;
    }
    const params = new URLSearchParams(new FormData(form));
    if (previous && params.toString() !== previous) {
      if (
        !confirm(
          "Your earlier response may already be saved. Send your edits as a new response?",
        )
      )
        return;
      nonce.value = crypto.randomUUID();
      params.set("_form_nonce", nonce.value);
    }
    previous = params.toString();
    pending = new AbortController();
    const signal = pending.signal;
    submit.disabled = true;
    cancel.hidden = false;
    const inputs = Array.from(
      form.querySelectorAll("input,textarea,select"),
    ).filter((el) => !el.disabled);
    inputs.forEach((el) => (el.disabled = true));
    try {
      for (let attempt = 0; attempt < 3 && !signal.aborted; attempt++) {
        say(attempt === 0 ? "Sending…" : "Retrying…");
        const request = new AbortController();
        const stop = () => request.abort();
        signal.addEventListener("abort", stop, { once: true });
        const timer = setTimeout(stop, 15000);
        let res, body;
        try {
          res = await fetch(endpoint, {
            method: "POST",
            body: params,
            credentials: "omit",
            redirect: "error",
            headers: { Accept: "application/json" },
            signal: request.signal,
          });
          body = await res.json();
        } catch {
          // Losing the response does not tell us whether the server wrote a record.
        } finally {
          clearTimeout(timer);
          signal.removeEventListener("abort", stop);
        }
        if (
          [200, 201].includes(res?.status) &&
          body?.status === "accepted" &&
          typeof body.id === "string" &&
          body.id
        ) {
          saved = true;
          previous = null;
          form.hidden = true;
          say(status.dataset.success);
          status.focus();
          return;
        }
        if (
          res &&
          res.status >= 400 &&
          res.status < 500 &&
          ![408, 429].includes(res.status)
        ) {
          if (res.status === 422) previous = null;
          say(
            [
              body?.error?.message || "Check your response and try again.",
              ...Object.values(body?.error?.fields ?? {}),
            ].join(" "),
          );
          status.focus();
          return;
        }
        if (signal.aborted) break;
        const hint = res?.headers.get("Retry-After");
        const delay = hint
          ? /^\d+$/.test(hint)
            ? Number(hint) * 1000
            : Date.parse(hint) - Date.now()
          : 0;
        const ms = Math.max(
          delay || 0,
          Math.min(30000, 2000 * 2 ** attempt + Math.random() * 400),
        );
        next = Date.now() + ms;
        if (attempt === 2 || ms > 30000) break;
        say(
          "Receipt unconfirmed. Retrying in " +
            Math.ceil(ms / 1000) +
            " seconds. Keep this page open.",
        );
        await wait(ms, signal);
      }
      say(
        "Receipt unconfirmed. Keep this page open and retry without editing to avoid a duplicate.",
      );
    } finally {
      pending = null;
      cancel.hidden = true;
      submit.disabled = false;
      submit.textContent = previous ? "Retry" : originalLabel;
      inputs.forEach((el) => (el.disabled = false));
    }
  });
})();
