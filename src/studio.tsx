import { Button } from "@astryxdesign/core/Button";
import {
  Monitor,
  Smartphone,
  Settings2,
  PanelsTopLeft,
  Share2,
  Workflow,
  History,
  FlaskConical,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowDown,
  Trash2,
  Plus,
  ArrowLeft,
  ExternalLink,
  Send,
} from "lucide-react";
import { choices, types, type Config, type Field } from "../shared/form";
import {
  api,
  link,
  message,
  origin,
  type FormDetail,
  type Member,
} from "./client";
import { CopyRow } from "./components";
function Input({ field: f }: { field: Field }) {
  const props = { name: f.key, required: f.required };
  if (choices(f.type) && f.type !== "select")
    return (
      <fieldset>
        <legend>{f.label}</legend>
        {f.options?.map((o, i) => (
          <label className="check" key={i}>
            <input
              name={f.key}
              type={f.type === "radio" ? "radio" : "checkbox"}
              value={o}
            />
            {o}
          </label>
        ))}
      </fieldset>
    );
  if (["consent", "checkbox"].includes(f.type))
    return (
      <label className="check">
        <input {...props} type="checkbox" />
        {f.label}
      </label>
    );
  return (
    <label>
      {f.label}
      {f.required ? " *" : ""}
      {f.type === "textarea" ? (
        <textarea {...props} rows={4} />
      ) : f.type === "select" ? (
        <select {...props}>
          <option value="">Select…</option>
          {f.options?.map((o, i) => (
            <option key={i}>{o}</option>
          ))}
        </select>
      ) : (
        <input {...props} type={f.type === "phone" ? "tel" : f.type} />
      )}
    </label>
  );
}
import { Rules } from "./rules";
export default function Studio({
  initial,
  members,
  close,
}: {
  initial: FormDetail;
  members: Member[];
  close: () => void;
}) {
  const [form, setForm] = useState(initial),
    [d, set] = useState(form.draft),
    [selected, select] = useState(0),
    [notice, note] = useState(""),
    [err, error] = useState(""),
    [busy, wait] = useState(false),
    [tab, open] = useState("Build");
  const [history, versions] = useState<
    { id: string; created: number; config: string }[]
  >([]);
  useEffect(() => {
    if (tab === "History")
      api<{ items: typeof history }>("/forms/" + form.id + "/versions")
        .then((r) => versions(r.items))
        .catch((e) => error(message(e)));
  }, [tab, form.id]);
  const [conflict, block] = useState(false);
  const lock = useRef(false),
    dirty = JSON.stringify(d) !== JSON.stringify(form.draft);
  const f = d.fields[selected];
  function update(part: Partial<Config>) {
    set({ ...d, ...part });
    note("");
    error("");
  }
  function edit(part: Partial<Field>) {
    update({
      fields: d.fields.map((v, i) => (selected === i ? { ...v, ...part } : v)),
    });
  }
  function move(step: number) {
    const a = [...d.fields],
      to = selected + step;
    a.splice(to, 0, ...a.splice(selected, 1));
    update({ fields: a });
    select(to);
  }
  async function save() {
    if (lock.current || conflict) return;
    lock.current = true;
    wait(true);
    try {
      const result = await api<{ rev: number }>(
        "/forms/" + form.id,
        "PATCH",
        d,
        form.rev,
      );
      setForm({ ...form, name: d.name, rev: result.rev, draft: d });
      note("Draft saved");
      error("");
    } catch (e) {
      error(message(e));
      if (message(e).includes("changed")) block(true);
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  useEffect(() => {
    if (!dirty || busy || conflict || err) return;
    const timer = setTimeout(save, 750);
    return () => clearTimeout(timer);
  }, [dirty, d, busy, conflict, err]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  async function action(kind: string) {
    if (busy || dirty || lock.current) return;
    wait(true);
    try {
      await api("/forms/" + form.id + "/" + kind, "POST", {}, form.rev);
      setForm(await api<FormDetail>("/forms/" + form.id));
      note(kind === "publish" ? "Published" : "Status updated");
      error("");
      if (kind === "publish") open("Share");
    } catch (e) {
      error(message(e));
    } finally {
      wait(false);
    }
  }
  const add = () => {
    let n = d.fields.length + 1;
    while (d.fields.some((x) => x.key === "field" + n)) n++;
    update({
      fields: [
        ...d.fields,
        {
          label: "New question",
          type: "text",
          key: "field" + n,
          required: false,
        },
      ],
    });
    select(d.fields.length);
  };
  const [mobile, setMobile] = useState(false);
  const live = tab === "Test" ? form.live : d;
  return (
    <main className="studio">
      <header>
        <button
          onClick={() => {
            if (!dirty || confirm("Discard unsaved edits?")) close();
          }}
        >
          <ArrowLeft /> Forms
        </button>
        <span className="grow form-title">
          <img src="/icon.svg" width="22" height="22" alt="" />
          {d.name}
        </span>
        <small role="status">
          {busy ? "Saving…" : dirty ? "Unsaved" : notice || form.status}
        </small>
        <button disabled={!dirty || busy || conflict} onClick={save}>
          Save
        </button>
        <Button
          label="Publish"
          icon={<Send />}
          className="cta"
          variant="primary"
          isDisabled={
            form.status === "archived" ||
            busy ||
            dirty ||
            conflict ||
            (d.hosted && !d.fields.length)
          }
          onClick={() => action("publish")}
        />
      </header>
      {err && (
        <div className="error" role="alert">
          {err}
          {conflict && (
            <>
              <p>Copy your draft before refreshing.</p>
              <textarea value={JSON.stringify(d)} readOnly />
            </>
          )}
        </div>
      )}
      <nav aria-label="Form studio" className="tabs">
        {Object.entries({
          Build: PanelsTopLeft,
          Settings: Settings2,
          Rules: Workflow,
          Share: Share2,
          Test: FlaskConical,
          History,
        }).map(([x, Icon]) => (
          <button
            aria-current={tab === x ? "page" : undefined}
            className={tab === x ? "selected" : ""}
            key={x}
            onClick={() => {
              open(x);
              note("");
            }}
          >
            <Icon />
            {x}
          </button>
        ))}
      </nav>
      <div className="studioGrid">
        <aside key={tab}>
          {tab === "Build" && (
            <>
              <h3>Form fields</h3>
              {d.fields.map((it, i) => (
                <button
                  className={"field " + (i === selected ? "selected" : "")}
                  key={i}
                  onClick={() => select(i)}
                >
                  {i + 1}. {it.label || it.key}
                  <small>{it.type}</small>
                </button>
              ))}
              <button onClick={add} disabled={d.fields.length >= 50}>
                <Plus />
                Add field
              </button>
              {f && (
                <div className="stack">
                  <hr />
                  <div className="row">
                    <b className="grow">Field settings</b>
                    <button
                      className="icon"
                      aria-label="Move up"
                      disabled={selected === 0}
                      onClick={() => move(-1)}
                    >
                      <ArrowUp />
                    </button>
                    <button
                      className="icon"
                      aria-label="Move down"
                      disabled={selected === d.fields.length - 1}
                      onClick={() => move(1)}
                    >
                      <ArrowDown />
                    </button>
                    <button
                      className="icon"
                      aria-label="Remove"
                      onClick={() => {
                        update({
                          fields: d.fields.filter((_, i) => i !== selected),
                        });
                        select(0);
                      }}
                    >
                      <Trash2 />
                    </button>
                  </div>
                  <label>
                    Label
                    <input
                      value={f.label}
                      onChange={(e) => edit({ label: e.target.value })}
                    />
                  </label>
                  <label>
                    Field key
                    <input
                      value={f.key}
                      disabled={form.live?.fields.some((x) => x.key === f.key)}
                      onChange={(e) => edit({ key: e.target.value })}
                    />
                  </label>
                  <label>
                    Type
                    <select
                      value={f.type}
                      onChange={(e) =>
                        edit({
                          type: e.target.value as Field["type"],
                          options: choices(e.target.value)
                            ? ["Option 1", "Option 2"]
                            : undefined,
                        })
                      }
                    >
                      {types.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  {choices(f.type) && (
                    <label>
                      Options, one per line
                      <textarea
                        value={f.options?.join("\n")}
                        onChange={(e) =>
                          edit({ options: e.target.value.split("\n") })
                        }
                      />
                    </label>
                  )}
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={f.required}
                      onChange={(e) => edit({ required: e.target.checked })}
                    />
                    Required
                  </label>
                </div>
              )}
            </>
          )}
          {tab === "Settings" && (
            <div className="stack">
              <h3>Settings</h3>
              {(["name", "description", "submit", "success"] as const).map(
                (k) => (
                  <label key={k}>
                    {
                      {
                        name: "Form title",
                        description: "Introduction",
                        submit: "Button text",
                        success: "Embedded confirmation",
                      }[k]
                    }
                    <input
                      value={d[k]}
                      onChange={(e) => update({ [k]: e.target.value })}
                    />
                  </label>
                ),
              )}
              <label>
                Hosted theme
                <select
                  value={d.theme}
                  onChange={(e) =>
                    update({ theme: e.target.value as Config["theme"] })
                  }
                >
                  {["light", "dark", "system"].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              {(["hosted", "strict", "embed"] as const).map((k) => (
                <label className="check" key={k}>
                  <input
                    type="checkbox"
                    checked={d[k]}
                    onChange={(e) => update({ [k]: e.target.checked })}
                  />
                  {
                    {
                      hosted: "Hosted page",
                      strict: "Reject unknown fields",
                      embed: "Allow any HTTPS parent to embed",
                    }[k]
                  }
                </label>
              ))}
              <label>
                Allowed HTTPS origins, one per line
                <textarea
                  placeholder="All origins"
                  value={d.origins.join("\n")}
                  onChange={(e) =>
                    update({
                      origins: e.target.value ? e.target.value.split("\n") : [],
                    })
                  }
                />
              </label>
              <label>
                Auto-assign responses
                <select
                  value={d.autoAssign || ""}
                  onChange={(e) =>
                    update({ autoAssign: e.target.value || null })
                  }
                >
                  <option value="">No automatic assignment</option>
                  {members
                    .filter((m) => m.role !== "viewer")
                    .map((m) => (
                      <option value={m.id} key={m.id}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          )}
          {tab === "Rules" && <Rules draft={d} update={update} />}
          {tab === "History" && (
            <div className="stack">
              <h3>Published versions</h3>
              <p>
                Restore a version into the draft and review it before
                publishing. The live version stays in place.
              </p>
              {!history.length && <small>No published versions yet.</small>}
              {history.map((h) => (
                <div key={h.id} className="panel stack">
                  <b>{JSON.parse(h.config).name}</b>
                  <small>
                    {new Date(h.created).toLocaleString()}{" "}
                    {form.version === h.id ? "· Current" : ""}
                  </small>
                  <button
                    disabled={busy || conflict}
                    onClick={() => {
                      if (confirm("Replace this draft with a saved version?")) {
                        set(JSON.parse(h.config));
                        error("");
                        select(0);
                        open("Build");
                      }
                    }}
                  >
                    Restore as draft
                  </button>
                </div>
              ))}
            </div>
          )}
          {tab === "Share" && (
            <div className="stack">
              <h3>Share form</h3>
              {!form.live ? (
                <p>Publish your form to start collecting responses.</p>
              ) : (
                <>
                  <span className="badge">{form.status}</span>
                  <CopyRow label="POST endpoint" value={link(form)} />
                  <CopyRow
                    label="HTML form tag"
                    value={`<form action="${link(form)}" method="post">`}
                  />
                  {form.live.hosted && (
                    <>
                      <CopyRow
                        label="Hosted link"
                        value={origin + "/s/" + form.public}
                      />
                      <a
                        target="_blank"
                        href={"/s/" + form.public}
                        rel="noreferrer"
                      >
                        Open hosted form <ExternalLink />
                      </a>
                    </>
                  )}
                  {form.live.hosted && form.live.embed && (
                    <CopyRow
                      label="Embed code"
                      value={`<iframe title="Form" src="${origin}/embed/${form.public}" width="100%" height="700" loading="lazy"></iframe>`}
                    />
                  )}
                  {form.status !== "archived" && (
                    <button
                      disabled={dirty || busy}
                      onClick={() =>
                        action(form.status === "active" ? "pause" : "resume")
                      }
                    >
                      {form.status === "active" ? "Pause" : "Resume"} collection
                    </button>
                  )}
                  {["active", "archived"].includes(form.status) && (
                    <button
                      disabled={dirty || busy}
                      onClick={() => {
                        if (
                          confirm(
                            form.status === "active"
                              ? "Archive and stop collecting responses?"
                              : "Restore to paused state?",
                          )
                        )
                          action(
                            form.status === "active" ? "archive" : "unarchive",
                          );
                      }}
                    >
                      {form.status === "active"
                        ? "Archive form"
                        : "Unarchive form"}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          {tab === "Test" && (
            <>
              <h3>Published version</h3>
              <p>
                Test responses land in the Test view and skip live automations.
              </p>
            </>
          )}
        </aside>
        <section className={"preview" + (mobile ? " phone" : "")}>
          <div className="preview-tools">
            <span className="kicker">
              {tab === "Test" ? "Test submission" : "Draft preview"}
            </span>
            <div role="group" aria-label="Preview width">
              <button
                className="icon"
                type="button"
                aria-label="Desktop preview"
                aria-pressed={!mobile}
                onClick={() => setMobile(false)}
              >
                <Monitor />
              </button>
              <button
                className="icon"
                type="button"
                aria-label="Mobile preview"
                aria-pressed={mobile}
                onClick={() => setMobile(true)}
              >
                <Smartphone />
              </button>
            </div>
          </div>
          {live ? (
            <form
              className="paper stack"
              onSubmit={async (e) => {
                e.preventDefault();
                if (tab !== "Test") return;
                const data: Record<string, unknown> = Object.create(null),
                  fd = new FormData(e.currentTarget);
                for (const k of fd.keys())
                  data[k] = fd.getAll(k).length > 1 ? fd.getAll(k) : fd.get(k);
                try {
                  await api(
                    "/forms/" + form.id + "/test-submissions",
                    "POST",
                    data,
                  );
                  note("Test received");
                  error("");
                } catch (ex) {
                  error(message(ex));
                }
              }}
            >
              <h2>{live.name}</h2>
              <p>{live.description}</p>
              {live.fields.map((it, i) => (
                <Input key={i} field={it} />
              ))}
              {!live.fields.length && (
                <p>
                  Flexible endpoint. Connect an existing website form using its
                  POST URL.
                </p>
              )}
              <button disabled={tab !== "Test"} className="primary">
                {tab === "Test" ? "Send test" : live.submit}
              </button>
            </form>
          ) : (
            <p>Publish a version to test it.</p>
          )}
        </section>
      </div>
    </main>
  );
}
