import "./style.css";
import { lazy, Suspense, useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { ArrowRight, FileText, CircleCheck, ShieldCheck } from "lucide-react";
import { api, message, logout, type Me } from "./client";
import { Brand } from "./components";
const Dashboard = lazy(() => import("./dashboard"));
const invite = location.pathname === "/invite" ? location.hash.slice(1) : "";
if (invite) history.replaceState(null, "", "/invite");
function SignIn({ claim, automatic }: { claim: boolean; automatic: boolean }) {
  const [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [recover, reset] = useState(
      !claim && !invite && location.pathname === "/recover",
    ),
    [join, register] = useState(!!invite);
  return (
    <main className="welcome">
      <section className="art">
        <Brand />
        <div className="intro">
          <div className="kicker">Private workspace</div>
          <h1>
            Every response,
            <br />
            <span>in one place.</span>
          </h1>
          <p>
            Build a form, connect your website and manage responses with your
            team.
          </p>
        </div>
        <div className="illustration" aria-hidden="true">
          <div className="sheet back" />
          <div className="sheet mid" />
          <div className="sheet front">
            <div className="row">
              <FileText />
              <b>Contact form</b>
            </div>
            <i />
            <i />
            <i />
            <div className="seal">
              <CircleCheck />
            </div>
          </div>
        </div>
        <small>Self hosted on Cloudflare Workers</small>
      </section>
      <section className="signin">
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            fail("");
            const data = Object.fromEntries(new FormData(e.currentTarget));
            try {
              if (recover) await api("/auth/recover", "POST", data);
              else if (claim) await api("/setup/claim", "POST", data);
              else if (join)
                await api("/auth/join", "POST", { ...data, proof: invite });
              if (!claim)
                await api("/auth/login", "POST", {
                  email: data.email,
                  password: data.password,
                });
              if (invite)
                await api("/invitations/accept", "POST", { token: invite });
              location.replace("/app");
            } catch (ex) {
              fail(message(ex));
              wait(false);
            }
          }}
        >
          <div className="mobile">
            <Brand />
          </div>
          <div className="kicker">
            <ShieldCheck />{" "}
            {claim
              ? "FIRST-TIME SETUP"
              : invite
                ? "TEAM INVITATION"
                : "WORKSPACE ACCESS"}
          </div>
          <h2>
            {claim
              ? "Create your workspace"
              : join
                ? "Join your team"
                : recover
                  ? "Reset your password"
                  : "Welcome back"}
          </h2>
          {automatic ? (
            <div className="setup-guide">
              <strong>Verify you own this deployment</strong>
              <p>
                Open{" "}
                <a
                  href="https://dash.cloudflare.com/?to=/:account/workers/d1/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Cloudflare D1 ↗
                </a>{" "}
                and choose this Worker’s database. In <b>Studio</b>, select{" "}
                <code>formnyx_setup</code> and copy the <code>code</code> value.
              </p>
              <small>Valid for 15 minutes. Refresh here if it expires.</small>
            </div>
          ) : (
            <p>
              {claim
                ? "Claim this installation with your bootstrap secret and create the owner account."
                : recover
                  ? "Enter your saved code and a new password. This consumes the code, ends all sessions and revokes your backup devices."
                  : "Sign in to access your forms and responses."}
            </p>
          )}
          {(claim || recover) && (
            <label>
              {recover
                ? "Recovery code"
                : automatic
                  ? "Owner code"
                  : "Bootstrap secret"}
              <input
                type="password"
                name="proof"
                required
                autoComplete={automatic ? "one-time-code" : "off"}
                placeholder={
                  automatic
                    ? "Paste the code from Cloudflare"
                    : recover
                      ? "From your offline copy"
                      : "From your deployment settings"
                }
              />
            </label>
          )}
          {(claim || join) && (
            <label>
              Your name
              <input name="name" required maxLength={80} autoComplete="name" />
            </label>
          )}
          <label>
            Email address
            <input
              type="email"
              name="email"
              required
              placeholder="you@company.com"
              autoComplete="email"
            />
          </label>
          <label>
            Password
            <input
              type="password"
              name="password"
              minLength={12}
              maxLength={128}
              required
              autoComplete={
                claim || join || recover ? "new-password" : "current-password"
              }
              placeholder="At least 12 characters"
            />
          </label>
          {error && (
            <div role="alert" className="error">
              {error}
            </div>
          )}
          <button className="primary large" disabled={busy}>
            {busy
              ? "Please wait…"
              : claim
                ? "Create workspace"
                : join
                  ? "Join workspace"
                  : recover
                    ? "Reset and sign in"
                    : "Sign in"}
            <ArrowRight />
          </button>
          {!claim && !invite && (
            <button
              type="button"
              onClick={() => {
                fail("");
                reset(!recover);
              }}
            >
              {recover ? "Back to sign in" : "Use a recovery code"}
            </button>
          )}
          {invite && (
            <button type="button" onClick={() => register(!join)}>
              {join ? "I already have an account" : "Create an account"}
            </button>
          )}
        </form>
      </section>
    </main>
  );
}
function App() {
  const [mode, set] = useState("loading"),
    [me, user] = useState<Me>(),
    [project, pick] = useState(
      new URLSearchParams(location.search).get("project"),
    ),
    [problem, fail] = useState("");
  useEffect(() => {
    (async () => {
      const status = await api<{
        claimed: boolean;
        staging: boolean;
        ownerCode?: boolean;
      }>("/setup/status");
      if (status.staging) document.body.classList.add("sandbox");
      if (!status.claimed) return set(status.ownerCode ? "auto" : "claim");
      if (invite) return set("login");
      const res = await fetch("/api/v1/me");
      if (res.status === 401) return set("login");
      if (!res.ok) throw new Error("Workspace unavailable");
      user((await res.json()) as Me);
    })().catch((e) => fail(message(e)));
  }, []);
  if (problem)
    return (
      <div className="empty">
        <h2>Workspace unavailable</h2>
        <p>{problem}</p>
        <button onClick={() => location.reload()}>Try again</button>
      </div>
    );
  if (me) {
    const p = me.projects.find((p) => p.id === project) || me.projects[0];
    if (!p)
      return (
        <div className="empty">
          <h2>No active project</h2>
          <p>Ask your team for an invitation.</p>
          <button onClick={logout}>Sign out</button>
        </div>
      );
    return (
      <Suspense
        fallback={
          <div className="empty" role="status">
            <Brand />
            Loading workspace…
          </div>
        }
      >
        <Dashboard key={p.id} me={me} project={p} switchTo={pick} />
      </Suspense>
    );
  }
  return mode === "loading" ? (
    <div className="empty">
      <Brand />
      Loading workspace…
    </div>
  ) : (
    <SignIn
      claim={mode === "claim" || mode === "auto"}
      automatic={mode === "auto"}
    />
  );
}
createRoot(document.getElementById("root")!).render(<App />);
