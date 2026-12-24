import { useEffect, useState } from "react";
import {
  Download,
  Trash2,
  Search,
  Undo2,
  Mail,
  MailOpen,
  X,
} from "lucide-react";
import {
  api,
  date,
  message,
  type Project,
  type Entry,
  type Member,
} from "./client";
const statuses = ["new", "in_progress", "resolved", "spam", "archived"];
type Note = { name: string; body: string; created: number };
export function Inbox({
  project,
  members,
  manager,
}: {
  project: Project;
  members: Member[];
  manager: boolean;
}) {
  const [entries, list] = useState<Entry[]>([]),
    [checked, check] = useState<Entry[]>([]),
    [status, filter] = useState(""),
    [tag, filterTag] = useState(""),
    [view, setView] = useState("all"),
    [search, query] = useState(""),
    [cursor, page] = useState(""),
    [next, more] = useState(""),
    [selected, select] = useState<Entry>(),
    [notes, update] = useState<Note[]>([]),
    [err, error] = useState(""),
    [tick, reload] = useState(0),
    [loading, wait] = useState(true);
  const staff = project.role !== "viewer",
    params = new URLSearchParams({
      view,
      cursor,
      q: search,
      status,
      tag,
    }).toString();
  useEffect(() => {
    check([]);
  }, [params, tick]);
  const path = "/projects/" + project.id;
  useEffect(() => {
    let active = true;
    wait(true);
    async function load() {
      try {
        const res = await api<{ items: Entry[]; nextCursor: string }>(
          path + "/submissions?" + params,
        );
        if (active) {
          list(res.items);
          more(res.nextCursor);
          error("");
        }
      } catch (e) {
        if (active) error(message(e));
      } finally {
        if (active) wait(false);
      }
    }
    const initial = setTimeout(load, 180),
      timer = setInterval(() => {
        if (!document.hidden) load();
      }, 30000);
    return () => {
      active = false;
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [params, tick]);
  useEffect(() => {
    update([]);
    let current = true;
    if (selected && staff && !selected.deleted)
      api<{ items: Note[] }>("/submissions/" + selected.id + "/notes")
        .then((r) => {
          if (current) update(r.items);
        })
        .catch((e) => error(message(e)));
    return () => {
      current = false;
    };
  }, [selected, tick]);
  async function change(
    e: Entry,
    data: Record<string, unknown> | "trash" | "restore",
  ) {
    if (
      data === "trash" &&
      !confirm("Move this response to trash for 30 days?")
    )
      return;
    try {
      await api(
        data === "restore"
          ? "/trash/submission/" + e.id + "/restore"
          : "/submissions/" + e.id,
        data === "trash" ? "DELETE" : data === "restore" ? "POST" : "PATCH",
        typeof data === "object" ? data : {},
        e.rev,
      );
      select(undefined);
      reload(tick + 1);
    } catch (ex) {
      error(message(ex));
    }
  }
  async function download(format: string) {
    try {
      const r = await fetch(
        "/api/v1" + path + "/export?" + params + "&format=" + format,
      );
      if (!r.ok)
        throw new Error("Export requires manager access and a recent sign-in.");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob());
      a.download = "responses." + format;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) {
      error(message(e));
    }
  }
  return (
    <>
      <div className="toolbar">
        <div className="search">
          <Search />
          <input
            aria-label="Search last 30 days"
            placeholder="Search last 30 days"
            value={search}
            onChange={(e) => {
              page("");
              query(e.target.value);
            }}
          />
        </div>
        <select
          aria-label="View"
          value={view}
          onChange={(e) => {
            page("");
            setView(e.target.value);
            select(undefined);
          }}
        >
          {[
            "all",
            "unread",
            ...(staff ? ["test"] : []),
            ...(manager ? ["trash"] : []),
          ].map((v) => (
            <option value={v} key={v}>
              {v === "all" ? "All responses" : v[0].toUpperCase() + v.slice(1)}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => {
            filter(e.target.value);
            page("");
          }}
        >
          <option value="">All statuses</option>
          {statuses.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        {staff && (
          <input
            style={{ maxWidth: 150 }}
            aria-label="Filter by tag"
            placeholder="Exact tag"
            value={tag}
            onChange={(e) => {
              filterTag(e.target.value);
              page("");
            }}
          />
        )}
        {manager && (
          <>
            <button onClick={() => download("csv")}>
              <Download />
              Page CSV
            </button>
            <button onClick={() => download("json")}>JSON</button>
          </>
        )}
      </div>
      {err && (
        <p role="alert" className="error">
          {err}
        </p>
      )}
      {!!checked.length && (
        <div className="toolbar">
          <b>{checked.length} selected</b>
          <select
            aria-label="Bulk status"
            value=""
            onChange={async (e) => {
              const status = e.target.value;
              if (
                !status ||
                !confirm(
                  "Change " + checked.length + " responses to " + status + "?",
                )
              )
                return;
              try {
                await api(path + "/bulk", "POST", {
                  status,
                  items: checked.map(({ id, rev }) => ({ id, rev })),
                });
                reload(tick + 1);
              } catch (e) {
                error(message(e));
                check([]);
              }
            }}
          >
            <option value="">Change status…</option>
            {statuses.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <button onClick={() => check([])}>Clear selection</button>
        </div>
      )}
      <div className="panel">
        {entries.length ? (
          entries.map((e) => (
            <div className="row" key={e.id}>
              {staff && !e.deleted && !e.test && (
                <input
                  type="checkbox"
                  aria-label={"Select " + e.name + " " + date(e.created)}
                  checked={checked.some((x) => x.id === e.id)}
                  onChange={(v) =>
                    check(
                      v.target.checked
                        ? [...checked, e]
                        : checked.filter((x) => x.id !== e.id),
                    )
                  }
                />
              )}
              <button
                style={{ minWidth: 0 }}
                className="entry"
                onClick={() => select(e)}
              >
                {e.unread ? <Mail /> : <MailOpen />}
                <span className="grow">
                  <b>
                    {String(
                      e.payload.name ||
                        e.payload.email ||
                        Object.values(e.payload)[0] ||
                        "Response",
                    )}
                  </b>
                  <small>
                    {e.name} ·{" "}
                    {Object.values(e.payload).map(String).join(" · ")}
                  </small>
                </span>
                {e.tags.length > 0 && <small>{e.tags.join(", ")}</small>}
                {e.assignee && (
                  <small>
                    {members.find((m) => m.id === e.assignee)?.name}
                  </small>
                )}
                <span className="badge">{e.status}</span>
                <small>{date(e.created)}</small>
              </button>
            </div>
          ))
        ) : (
          <div className="empty">
            <Mail />
            <h3>{loading ? "Loading…" : "No responses here"}</h3>
            <p>
              {view === "test"
                ? "Use the Test tab in Studio to send a response."
                : "Responses from your forms will appear here."}
            </p>
          </div>
        )}
      </div>
      <div className="row">
        {cursor && <button onClick={() => page("")}>First page</button>}
        {next && <button onClick={() => page(next)}>Next page</button>}
      </div>
      {selected && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => select(undefined)}
          className="drawer"
        >
          <div className="row">
            <b className="grow">{selected.name}</b>
            <button
              className="icon"
              aria-label="Close"
              onClick={() => select(undefined)}
            >
              <X />
            </button>
          </div>
          <small>{date(selected.created)}</small>
          {Object.entries(selected.payload).map(([k, v]) => (
            <div className="answer" key={k}>
              <small>{k}</small>
              <p>{typeof v === "object" ? JSON.stringify(v) : String(v)}</p>
            </div>
          ))}
          {staff && !selected.deleted && (
            <div className="stack">
              <div className="row">
                <select
                  value={selected.status}
                  aria-label="Status"
                  onChange={(e) => change(selected, { status: e.target.value })}
                >
                  {statuses.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
                <button
                  onClick={() => change(selected, { unread: !selected.unread })}
                >
                  {selected.unread ? "Mark read" : "Mark unread"}
                </button>
                <button
                  title="Move to trash"
                  aria-label="Move to trash"
                  onClick={() => change(selected, "trash")}
                >
                  <Trash2 />
                </button>
              </div>
              <select
                aria-label="Assign to"
                defaultValue={selected.assignee || ""}
                onChange={(e) =>
                  change(selected, {
                    assigneeId:
                      e.target.value === "none" ? null : e.target.value,
                  })
                }
              >
                <option disabled value="">
                  Assign to…
                </option>
                <option value="none">Unassign</option>
                {members
                  .filter((m) => m.role !== "viewer")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
              </select>
              <form
                className="row"
                onSubmit={(event) => {
                  event.preventDefault();
                  change(selected, {
                    tags: String(new FormData(event.currentTarget).get("tags"))
                      .split(",")
                      .map((t) => t.trim())
                      .filter(Boolean),
                  });
                }}
              >
                <label className="grow">
                  Tags, comma separated
                  <input name="tags" defaultValue={selected.tags.join(", ")} />
                </label>
                <button>Save tags</button>
              </form>
              <h3>Private notes</h3>
              {notes.map((n) => (
                <div key={n.created}>
                  <small>
                    {n.name} · {date(n.created)}
                  </small>
                  <p>{n.body}</p>
                </div>
              ))}
              <form
                className="stack"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  try {
                    await api(
                      "/submissions/" + selected.id + "/notes",
                      "POST",
                      { body: new FormData(form).get("text") },
                    );
                    form.reset();
                    reload(tick + 1);
                  } catch (ex) {
                    error(message(ex));
                  }
                }}
              >
                <textarea
                  name="text"
                  required
                  aria-label="Private note"
                  placeholder="Add a note for your team"
                />
                <button>Add note</button>
              </form>
            </div>
          )}
          {manager && !!selected.deleted && (
            <button onClick={() => change(selected, "restore")}>
              <Undo2 /> Restore response
            </button>
          )}
          {err && <p className="error">{err}</p>}
        </dialog>
      )}
    </>
  );
}
