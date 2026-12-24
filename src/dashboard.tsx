import "./theme.css";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Button } from "@astryxdesign/core/Button";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { NewWorkspace, QuickFind, FormLibrary } from "./workspace";
import {
  BellRing,
  Building2,
  BookOpen,
  ChevronRight,
  Search,
} from "lucide-react";
import { Notifications } from "./notifications";
import { Account } from "./account";
import { Vault } from "./vault";
import { lazy, useState, useEffect } from "react";
import {
  Layers,
  Inbox as InboxIcon,
  Users,
  Activity,
  Plus,
  LogOut,
  BarChart3,
  FileText,
  Code2,
  X,
  ArrowUpRight,
  ShieldCheck,
} from "lucide-react";
import {
  api,
  templates,
  message,
  date,
  type FormRow,
  type Me,
  type Member,
  type FormDetail,
  type Project,
} from "./client";
import { Brand, CopyRow } from "./components";
import { logout } from "./client";
import { Inbox } from "./inbox";

const Studio = lazy(() => import("./studio"));
export default function Workspace(props: {
  me: Me;
  project: Project;
  switchTo: (id: string) => void;
}) {
  return (
    <Theme theme={neutralTheme} mode="light">
      <Dashboard {...props} />
    </Theme>
  );
}
function Dashboard({
  me,
  project,
  switchTo,
}: {
  me: Me;
  project: Project;
  switchTo: (id: string) => void;
}) {
  const [showSearch, setSearch] = useState(false);
  const [workspace, createWorkspace] = useState<
    "organization" | "project" | null
  >(null);
  const [tab, open] = useState("Forms"),
    [rows, forms] = useState<FormRow[]>([]),
    [members, people] = useState<Member[]>([]),
    [editing, edit] = useState<FormDetail>(),
    [create, choose] = useState(false),
    [err, error] = useState(""),
    [tick, refresh] = useState(0),
    [busy, wait] = useState(false),
    [pendingInvites, pending] = useState<
      { id: string; role: string; expires: number }[]
    >([]),
    [audit, events] = useState<
      { id: number; name: string; action: string; created: number }[]
    >([]),
    [invitation, setLink] = useState(""),
    [totals, count] = useState<{ status: string; total: number }[]>([]),
    [health, report] = useState<{
      last_cron: number;
      probe_received: number;
      pending: number;
      failed: number;
      ambiguous: number;
      trash: number;
      expired: number;
      last_kit: number;
    }>();
  const root = "/projects/" + project.id,
    manager = ["manager", "owner"].includes(project.role),
    owner = project.role === "owner";
  async function run(fn: () => Promise<void>) {
    wait(true);
    error("");
    try {
      await fn();
    } catch (e) {
      error(message(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    run(async () => {
      forms((await api<{ items: FormRow[] }>(root + "/forms")).items);
      if (project.role !== "viewer")
        people((await api<{ items: Member[] }>(root + "/members")).items);
      if (tab === "Members" && owner) {
        pending(
          (await api<{ items: typeof pendingInvites }>(root + "/invitations"))
            .items,
        );
        events((await api<{ items: typeof audit }>(root + "/audit")).items);
      }
      if (tab === "Analytics")
        count(
          (
            await api<{ items: { status: string; total: number }[] }>(
              root + "/analytics",
            )
          ).items,
        );
      if (tab === "Safety Net" && me.owner)
        report(await api("/settings/health"));
    });
  }, [tick, tab]);
  const editor = (id: string) =>
    run(async () => {
      edit(await api<FormDetail>("/forms/" + id));
      choose(false);
    });
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k" &&
        !editing &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        setSearch(true);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [editing]);
  if (editing)
    return (
      <Studio
        initial={editing}
        members={members}
        close={() => {
          edit(undefined);
          refresh(tick + 1);
        }}
      />
    );
  const nav = [
    { name: "Forms", icon: Layers },
    { name: "Inbox", icon: InboxIcon },
    { name: "Analytics", icon: BarChart3 },
    ...(manager
      ? [
          { name: "Members", icon: Users },
          { name: "Alerts", icon: BellRing },
        ]
      : []),
    ...(me.owner ? [{ name: "Safety Net", icon: Activity }] : []),
    { name: "Account", icon: ShieldCheck },
  ];
  return (
    <div className="shell">
      <a className="skip" href="#workspace">
        Skip to content
      </a>
      <aside className="sidebar">
        <Brand />
        <div className="work">
          <label>
            <span className="kicker">Workspace</span>
            <select
              aria-label="Workspace"
              value={project.id}
              onChange={(e) => switchTo(e.target.value)}
            >
              {me.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {me.projects.length === 1
                    ? p.name
                    : p.organization + " / " + p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button
          className="jump"
          aria-label="Quick search"
          aria-keyshortcuts="Control+K Meta+K"
          onClick={() => setSearch(true)}
        >
          <Search />
          <span className="grow">Quick search</span>
          <kbd>{/Mac/.test(navigator.platform) ? "⌘" : "Ctrl "}K</kbd>
        </button>
        <select
          className="mobile-nav"
          aria-label="Go to page"
          value={tab}
          onChange={(e) => open(e.target.value)}
        >
          {nav.map((item) => (
            <option key={item.name}>{item.name}</option>
          ))}
        </select>
        <nav aria-label="Workspace pages">
          {nav.map((n) => (
            <div key={n.name}>
              {(n.name === "Forms" ||
                n.name === "Members" ||
                n.name === "Account") && (
                <div className="kicker">
                  {n.name === "Forms"
                    ? "Project"
                    : n.name === "Members"
                      ? "Management"
                      : "Personal"}
                </div>
              )}
              <button
                aria-current={tab === n.name ? "page" : undefined}
                className={tab === n.name ? "selected" : ""}
                onClick={() => open(n.name)}
              >
                <n.icon />
                {n.name}
              </button>
            </div>
          ))}
        </nav>
        {me.owner && (
          <div className="actions">
            <button onClick={() => createWorkspace("project")}>
              <Plus />
              New project
            </button>
            <button onClick={() => createWorkspace("organization")}>
              <Plus />
              New organization
            </button>
          </div>
        )}
        <div className="profile">
          <Avatar name={me.name} size="sm" tooltip={false} />
          <div className="grow">
            <b>{me.name}</b>
            <small>{project.role}</small>
          </div>
          <button className="icon" aria-label="Sign out" onClick={logout}>
            <LogOut />
          </button>
        </div>
      </aside>
      <main className="dashboard" id="workspace" tabIndex={-1}>
        <div className="crumb">
          <Building2 />
          <span>{project.organization}</span>
          <ChevronRight />
          <span>{project.name}</span>
          <ChevronRight />
          <b>{tab}</b>
          <span className="grow" />
          <a
            href="https://github.com/formnyx/formnyx/blob/main/docs/usage.md"
            rel="noreferrer"
            target="_blank"
          >
            <BookOpen />
            Docs
            <ArrowUpRight />
          </a>
        </div>
        <div className="screen" key={tab}>
          <header>
            <div className="grow">
              <h1>{tab}</h1>
              <p>
                {
                  (
                    {
                      Forms: "Create, publish and connect your forms.",
                      Inbox: "Review responses and follow up with your team.",
                      Analytics: "Response activity over the last 30 days.",
                      Members: "Manage access to this project.",
                      Alerts:
                        "Set up notifications and check delivery history.",
                      Account: "Protect access and manage your sessions.",
                      "Safety Net": "Check the health of your installation.",
                    } as Record<string, string>
                  )[tab]
                }
              </p>
            </div>
            {manager && tab === "Forms" && (
              <Button
                variant="primary"
                className="cta"
                label="New form"
                icon={<Plus />}
                onClick={() => choose(true)}
              />
            )}
          </header>
          {err && (
            <p role="alert" className="error">
              {err}
            </p>
          )}
          {tab === "Forms" && (
            <FormLibrary
              rows={rows}
              manager={manager}
              busy={busy}
              create={() => choose(true)}
              edit={editor}
            />
          )}
          {tab === "Alerts" && <Notifications root={root} owner={owner} />}
          {tab === "Account" && <Account />}
          {tab === "Inbox" && (
            <Inbox project={project} members={members} manager={manager} />
          )}
          {tab === "Analytics" && (
            <div className="panel stack">
              <h2>
                {totals
                  .filter((t) => t.status !== "spam")
                  .reduce((a, t) => a + t.total, 0)}{" "}
                responses
              </h2>
              <p>Excludes spam, tests and trash</p>
              {!busy && !totals.length && (
                <p>Publish a form to start collecting responses.</p>
              )}
              {totals.map((t) => (
                <div className="row" key={t.status}>
                  <b>{t.status}</b>
                  <div className="grow">
                    <ProgressBar
                      label={t.status}
                      isLabelHidden
                      hasValueLabel={false}
                      max={Math.max(1, ...totals.map((item) => item.total))}
                      value={t.total}
                    />
                  </div>
                  {t.total}
                </div>
              ))}
            </div>
          )}
          {tab === "Members" && (
            <div className="panel stack">
              {owner && (
                <form
                  className="row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const role = new FormData(e.currentTarget).get("role");
                    run(async () => {
                      setLink(
                        (
                          await api<{ link: string }>(
                            root + "/members",
                            "POST",
                            {
                              role,
                            },
                          )
                        ).link,
                      );
                      refresh(tick + 1);
                    });
                  }}
                >
                  <select name="role" aria-label="Invitation role">
                    <option value="viewer">Viewer</option>
                    <option value="operator">Operator</option>
                    <option value="manager">Manager</option>
                  </select>
                  <button className="primary" disabled={busy}>
                    Create invitation
                  </button>
                </form>
              )}
              {invitation && (
                <>
                  <CopyRow
                    label="Private invitation · expires in 24 hours"
                    value={invitation}
                  />
                  <p>
                    Share privately. Anyone with this link can accept the
                    invitation once.
                  </p>
                </>
              )}
              {owner && pendingInvites.length > 0 && (
                <>
                  <h3>Pending invitations</h3>
                  {pendingInvites.map((i) => (
                    <div className="row" key={i.id}>
                      <b>{i.role}</b>
                      <small className="grow">Expires {date(i.expires)}</small>
                      <button
                        disabled={busy}
                        onClick={() => {
                          if (confirm("Revoke this invitation?"))
                            run(async () => {
                              await api(
                                root + "/invitations/" + i.id,
                                "DELETE",
                              );
                              setLink("");
                              refresh(tick + 1);
                            });
                        }}
                      >
                        Revoke invitation
                      </button>
                    </div>
                  ))}
                </>
              )}
              <h3>Project team</h3>
              {members.map((m) => (
                <div className="row" key={m.id}>
                  <Avatar name={m.name} size="sm" tooltip={false} />
                  <b className="grow">{m.name}</b>
                  <span className="badge">{m.role}</span>
                  {owner && m.role !== "owner" && (
                    <button
                      onClick={() => {
                        if (
                          confirm("Remove project access for " + m.name + "?")
                        )
                          run(async () => {
                            await api(root + "/members/" + m.id, "DELETE");
                            refresh(tick + 1);
                          });
                      }}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
              {owner && audit.length > 0 && (
                <details>
                  <summary>Recent project activity</summary>
                  {audit.map((a) => (
                    <p key={a.id}>
                      {a.name} · {a.action.replaceAll("_", " ")} ·{" "}
                      {date(a.created)}
                    </p>
                  ))}
                </details>
              )}
            </div>
          )}
          {tab === "Safety Net" && (
            <div className="panel stack">
              <h3>Background processing</h3>
              {health?.last_cron && Date.now() - health.last_cron > 900000 && (
                <p className="error">
                  The scheduler has not checked in for over 15 minutes. Inspect
                  the Worker before relying on automated tasks.
                </p>
              )}
              <p>
                Last scheduled run ·{" "}
                {health?.last_cron ? date(health.last_cron) : "Not observed"}
              </p>
              <p>
                Queue check ·{" "}
                {health?.probe_received
                  ? date(health.probe_received)
                  : "Not observed"}
              </p>
              <p>Pending assignments · {health?.pending ?? "Unknown"}</p>
              <p>
                Failed alerts · {health?.failed ?? "Unknown"} · Unconfirmed
                sends · {health?.ambiguous ?? "Unknown"}
              </p>
              <p>
                Recoverable responses · {health?.trash ?? "Unknown"} · Expired
                awaiting purge · {health?.expired ?? "Unknown"}
              </p>
              <hr />
              <Vault key={project.org} project={project} />
              <hr />
              <h3>Data protection</h3>
              <p>
                Removed responses stay in Inbox → Trash for 30 days. Use the
                Inbox export controls for a manual copy of each page. For an
                encrypted installation snapshot, use the recovery tool described
                in OPERATIONS.md. It pauses intake during export.
              </p>
              <p>
                Last export session ended ·{" "}
                {health?.last_kit ? date(health.last_kit) : "Not observed"}.
                Verify the archive on your own device.
              </p>
              <button onClick={() => refresh(tick + 1)}>Refresh</button>
            </div>
          )}
        </div>
      </main>
      {showSearch && (
        <QuickFind
          rows={manager ? rows : []}
          nav={nav}
          close={() => setSearch(false)}
          navigate={open}
          edit={editor}
        />
      )}
      {workspace && (
        <NewWorkspace
          org={workspace === "organization"}
          projectOrg={project.org}
          close={() => createWorkspace(null)}
        />
      )}
      {create && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => choose(false)}
        >
          <div className="row">
            <h2 className="grow">New form</h2>
            <button
              className="icon"
              aria-label="Close"
              onClick={() => choose(false)}
            >
              <X />
            </button>
          </div>
          <p>
            Choose a starting point. Your draft stays private until published.
          </p>
          <div className="templates">
            {Object.entries(templates).map(([name, d]) => (
              <button
                disabled={busy}
                key={name}
                onClick={() =>
                  run(async () => {
                    const { id } = await api<{ id: string }>(
                      root + "/forms",
                      "POST",
                      d,
                    );
                    await editor(id);
                  })
                }
              >
                {d.hosted ? <FileText /> : <Code2 />}
                <b>{name}</b>
                <small>
                  {d.hosted ? d.fields.length + " fields" : "Existing website"}
                </small>
              </button>
            ))}
          </div>
          {err && <p className="error">{err}</p>}
        </dialog>
      )}
    </div>
  );
}
