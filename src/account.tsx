import { useEffect, useState } from "react";
import { api, date, message } from "./client";
import { CopyRow } from "./components";
export function Account() {
  const [created, set] = useState<number | null>();
  const [code, show] = useState("");
  const [result, say] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    api<{ created: number | null }>("/account")
      .then((r) => set(r.created))
      .catch((e) => say(message(e)));
  }, []);
  async function run(action: string) {
    if (
      !confirm(
        action === "recovery"
          ? "Replace any previous recovery code? Save the new code offline."
          : "Sign out on all other devices?",
      )
    )
      return;
    say("");
    wait(true);
    try {
      const r = await api<{ proof: string; revoked: number }>(
        "/account/" + action,
        "POST",
        {},
      );
      if (action === "recovery") {
        show(r.proof);
        set(Date.now());
      } else say("Sessions revoked · " + r.revoked);
    } catch (e) {
      say(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel stack">
      <h3>Account recovery</h3>
      <p>
        Use a single-use code to reset your password without email. Keep it
        offline. A reset signs you out everywhere and revokes your backup
        devices.
      </p>
      <small>
        {created === undefined
          ? "Checking…"
          : created
            ? "Code issued " + date(created)
            : "No recovery code"}
      </small>
      <button disabled={busy} onClick={() => run("recovery")}>
        {created ? "Replace" : "Create"} recovery code
      </button>
      {code && (
        <>
          <CopyRow
            label="Save this code now. It will only be shown once."
            value={code}
          />
          <button onClick={() => show("")}>I saved my code</button>
        </>
      )}
      <hr />
      <h3>Sessions</h3>
      <button disabled={busy} onClick={() => run("revoke-others")}>
        Sign out other devices
      </button>
      <p role="status">{result}</p>
    </section>
  );
}
