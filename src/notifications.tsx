import { Button } from "@astryxdesign/core/Button";
import { Cloud, Send, KeyRound } from "lucide-react";
import { useEffect, useState } from "react";
import {
  BellRing,
  CheckCircle2,
  Mail,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { api, date, message } from "./client";
import { providers, regions, type Provider } from "../shared/email";
import "./notifications.css";
type Target = {
  id: string;
  channel: "email" | "slack";
  state: string;
  provider?: Provider;
  recipient?: string;
  unavailable?: boolean;
  tested?: number;
};
type Status = {
  available: { configured: boolean; native: boolean; slack: boolean };
  targets: Target[];
  history: {
    id: string;
    channel: string;
    state: string;
    attempts: number;
    updated: number;
    active: number;
  }[];
};
const instructions = {
  cloudflare:
    "Onboard your sending domain and verify the recipient on Free. Use an API token scoped to email sending for this account.",
  native:
    "Uses the Worker’s email binding. Use a sender on your configured domain and a verified recipient on Free.",
  ses: "Use a verified sender and a dedicated IAM key with ses:SendEmail access in the selected region. In the SES sandbox the recipient must also be verified.",
  resend:
    "Verify your sender domain, then create a sending-only API key restricted to that domain.",
};
const labels = {
  draft: "Awaiting test",
  tested: "Awaiting confirmation",
  testing: "Testing",
  active: "Active",
};
const outcomes = {
  accepted: "Your provider accepted the test.",
  unknown:
    "The provider did not confirm the request. Check its activity log before retrying.",
  failed:
    "The provider rejected the test. Check sending permissions, region and address verification. Remove and reconnect to change credentials.",
  limited: "Your provider is limiting requests. Try again later.",
};
export function Notifications({
  root,
  owner,
}: {
  root: string;
  owner: boolean;
}) {
  const path = root + "/notifications";
  const [data, show] = useState<Status>();
  const [provider, pick] = useState<Provider>("cloudflare");
  const [busy, wait] = useState(false);
  const [info, say] = useState("");
  const [error, fail] = useState("");
  const email = data?.targets.find((x) => x.channel === "email");
  const slack = data?.targets.find((x) => x.channel === "slack");
  async function load() {
    show(await api<Status>(path));
  }
  useEffect(() => {
    load().catch((e) => fail(message(e)));
  }, [path]);
  async function act(route: string, question?: string, input: unknown = {}) {
    if (busy || (question && !confirm(question))) return;
    wait(true);
    say("");
    fail("");
    try {
      const result = await api<{ outcome?: keyof typeof outcomes }>(
        path + route,
        "POST",
        input,
      );
      if (result.outcome) say(outcomes[result.outcome]);
      await load();
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  function controls(t: Target) {
    const route = "/" + t.id;
    const isMail = t.channel === "email";
    return (
      <>
        <div className="row">
          <strong className="grow">
            {isMail ? (t.provider ? providers[t.provider] : "Email") : "Slack"}{" "}
            {t.recipient && " · " + t.recipient}
          </strong>
          <span className={"badge " + t.state}>
            {labels[t.state as keyof typeof labels] || t.state}
          </span>
        </div>
        {t.unavailable && (
          <p role="alert">
            Configuration unavailable. Restore your Worker settings or reconnect
            this destination.
          </p>
        )}
        {owner && t.state === "tested" && isMail && (
          <form
            className="email-confirm"
            onSubmit={(e) => {
              e.preventDefault();
              void act(
                route + "/enable",
                "Enable automatic email for all new live responses in this project?",
                { code: new FormData(e.currentTarget).get("code") },
              );
            }}
          >
            <label>
              Verification code
              <input
                name="code"
                autoComplete="one-time-code"
                required
                minLength={8}
                maxLength={8}
                pattern="[a-fA-F0-9]{8}"
                placeholder="8 characters"
              />
            </label>
            <button disabled={busy} className="primary">
              Verify and enable
            </button>
            <small>
              Check your recipient inbox. The code expires in 15 minutes or
              after five incorrect attempts. Requesting a new code invalidates
              the previous one.
            </small>
          </form>
        )}
        {owner && (
          <div className="row alert-actions">
            {(t.state === "draft" || (isMail && t.state === "tested")) &&
              !t.unavailable && (
                <button
                  className={t.state === "draft" ? "primary" : ""}
                  disabled={busy}
                  onClick={() =>
                    act(
                      route + "/test",
                      isMail
                        ? "Send one verification email to the saved recipient?"
                        : "Send a test to this Slack channel?",
                    )
                  }
                >
                  {isMail
                    ? t.state === "draft"
                      ? "Send verification email"
                      : "Send another code"
                    : "Send test"}
                </button>
              )}
            {!isMail && t.state === "tested" && (
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  act(
                    route + "/enable",
                    "Enable automatic Slack alerts for this project?",
                  )
                }
              >
                Enable
              </button>
            )}
            <button
              disabled={busy}
              onClick={() =>
                act(
                  route + "/disable",
                  "Remove the saved configuration and cancel pending alerts? In-flight alerts may still arrive.",
                )
              }
            >
              Disconnect {isMail ? "email" : "Slack"}
            </button>
          </div>
        )}
      </>
    );
  }
  return (
    <div className="stack notifications">
      <section className="panel stack">
        <div className="row">
          <span className="tile">
            <Mail />
          </span>
          <div className="grow">
            <h3>Email notifications</h3>
            <p>Get an email when someone submits a live response.</p>
          </div>
        </div>
        {owner && data && (
          <ol className="steps" aria-label="Email setup progress">
            {["Connect provider", "Verify mailbox", "Active alerts"].map(
              (title, i) => {
                const stage =
                  email?.state === "active"
                    ? 2
                    : email?.state === "tested"
                      ? 1
                      : 0;
                return (
                  <li
                    key={title}
                    aria-current={stage === i ? "step" : undefined}
                    className={i < stage ? "complete" : ""}
                  >
                    {i < stage ? <CheckCircle2 /> : <b>{i + 1}</b>}
                    {title}
                  </li>
                );
              },
            )}
          </ol>
        )}
        {data &&
          (!email ? (
            owner ? (
              <>
                <div
                  className="provider-choice"
                  role="group"
                  aria-label="Email provider"
                >
                  {(["cloudflare", "ses", "resend"] as const).map((p) => (
                    <button
                      key={p}
                      aria-pressed={p === provider}
                      onClick={() => {
                        pick(p);
                        fail("");
                        say("");
                      }}
                    >
                      <span aria-hidden="true" className={"stamp " + p}>
                        {p === "cloudflare" ? (
                          <Cloud />
                        ) : p === "ses" ? (
                          <Send />
                        ) : (
                          "R"
                        )}
                      </span>
                      {providers[p]}
                      {p === provider && <CheckCircle2 />}
                    </button>
                  ))}
                </div>
                <form
                  key={provider}
                  className="stack email-setup"
                  autoComplete="off"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const fields = Object.fromEntries(new FormData(form));
                    const native =
                      provider === "cloudflare" && data.available.native;
                    void act("", undefined, {
                      channel: "email",
                      config:
                        native && data.available.configured
                          ? undefined
                          : {
                              provider: native ? "native" : provider,
                              ...fields,
                            },
                    });
                  }}
                >
                  <p>
                    {
                      instructions[
                        provider === "cloudflare" && data.available.native
                          ? "native"
                          : provider
                      ]
                    }
                  </p>
                  {provider === "cloudflare" && data.available.configured ? (
                    <p>
                      Formnyx detected a configured sender and recipient on this
                      Worker. Save them to send a verification email.
                    </p>
                  ) : (
                    <div className="mail-fields">
                      <label>
                        Sender address
                        <input
                          type="email"
                          required
                          name="from"
                          placeholder="forms@example.com"
                          maxLength={254}
                        />
                      </label>
                      <label>
                        Recipient address
                        <input
                          type="email"
                          required
                          name="to"
                          placeholder="team@example.com"
                          maxLength={254}
                        />
                      </label>
                      {provider === "cloudflare" && !data.available.native && (
                        <>
                          <label>
                            Cloudflare account ID
                            <input
                              required
                              name="accountId"
                              minLength={32}
                              maxLength={32}
                              pattern="[a-f0-9]{32}"
                              placeholder="32 lowercase hexadecimal characters"
                            />
                          </label>
                          <label>
                            Cloudflare API token
                            <input
                              required
                              name="token"
                              type="password"
                              minLength={16}
                              maxLength={256}
                              autoComplete="new-password"
                            />
                          </label>
                        </>
                      )}
                      {provider === "resend" && (
                        <label className="full">
                          Resend API key
                          <input
                            required
                            type="password"
                            name="token"
                            autoComplete="new-password"
                            placeholder="re_…"
                            minLength={16}
                            maxLength={256}
                          />
                        </label>
                      )}
                      {provider === "ses" && (
                        <>
                          <label className="full">
                            AWS region
                            <select name="region" defaultValue="us-east-1">
                              {regions.map((r) => (
                                <option key={r}>{r}</option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Access key ID
                            <input
                              required
                              name="accessKeyId"
                              minLength={20}
                              maxLength={20}
                              pattern="AKIA[A-Z0-9]{16}"
                              placeholder="AKIA…"
                            />
                          </label>
                          <label>
                            Secret access key
                            <input
                              required
                              name="secretAccessKey"
                              type="password"
                              minLength={40}
                              maxLength={40}
                              autoComplete="new-password"
                            />
                          </label>
                        </>
                      )}
                    </div>
                  )}
                  <small className="privacy">
                    <ShieldCheck />
                    Credentials are encrypted. Saving sends nothing. Verify the
                    recipient before enabling alerts.
                  </small>
                  <div className="row">
                    <Button
                      className="cta"
                      variant="primary"
                      icon={<KeyRound />}
                      type="submit"
                      label="Save email settings"
                      isLoading={busy}
                    />
                  </div>
                </form>
              </>
            ) : (
              <small>The project owner can set up email alerts.</small>
            )
          ) : (
            controls(email)
          ))}
        <small>
          Alerts contain no submitted fields, private notes or respondent email
          addresses.
        </small>
      </section>
      {info && (
        <div className="panel" role="status">
          {info}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {data && (slack || data.available.slack) && (
        <section className="panel stack">
          {slack
            ? controls(slack)
            : owner && (
                <form
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act("", undefined, {
                      channel: "slack",
                      url: new FormData(e.currentTarget).get("url"),
                    });
                  }}
                >
                  <label>
                    Slack incoming webhook
                    <input
                      type="password"
                      name="url"
                      autoComplete="new-password"
                      required
                    />
                  </label>
                  <button disabled={busy}>Save Slack settings</button>
                </form>
              )}
        </section>
      )}
      <section className="panel stack">
        <div className="row">
          <BellRing />
          <h3 className="grow">Recent deliveries</h3>
          <button
            disabled={busy}
            onClick={() => load().catch((e) => fail(message(e)))}
          >
            <RefreshCw />
            Refresh
          </button>
        </div>
        <p>
          Alerts queue when a response arrives. A five-minute check picks up
          missed jobs. Accepted means the provider took the request. Check
          unknown outcomes with the provider.
        </p>
        {data?.history.length === 0 && <small>No alerts yet.</small>}
        {data?.history.map((d) => (
          <div className="row alert-actions" key={d.id}>
            <b>{d.channel}</b>
            <span className="badge">{d.state}</span>
            <small className="grow">
              {date(d.updated)} · Attempts {d.attempts}
            </small>
            {d.state === "failed" && !!d.active && (
              <button
                disabled={busy}
                onClick={() =>
                  act("/" + d.id + "/replay", "Retry this failed notification?")
                }
              >
                Retry
              </button>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
