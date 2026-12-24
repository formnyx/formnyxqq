import { useState, useEffect } from "react";
import { api, date, message, type Project } from "./client";
import { CopyRow } from "./components";
type Device = {
  id: string;
  label: string;
  expires: number;
  reported: number | null;
  ack: number | null;
};
type State = {
  enabled: number;
  head: number;
  floor: number;
  devices: Device[];
};
export function Vault({ project }: { project: Project }) {
  const path = "/organizations/" + project.org + "/vault";
  const [state, set] = useState<State>(),
    [err, error] = useState(""),
    [token, show] = useState(""),
    [busy, wait] = useState(false);
  async function run(fn?: () => Promise<void>) {
    wait(true);
    error("");
    try {
      await fn?.();
      set(await api<State>(path));
    } catch (e) {
      error(message(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    run();
  }, [path]);
  return (
    <div className="stack">
      <h3>Local Vault · {project.organization}</h3>
      <p>
        Keep a copy of original live responses, including recoverable trash, on
        your own encrypted drive. A device can read all projects in this
        organization. Revocation stops future sync but cannot erase downloaded
        files.
      </p>
      {err && (
        <p role="alert" className="error">
          {err}
        </p>
      )}
      {state && (
        <>
          <div className="row">
            <span className="badge">
              {state.enabled ? "Capture enabled" : "Off"}
            </span>
            <button
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    state.enabled
                      ? "Disable capture and revoke all devices?"
                      : "Enable change capture for this organization? Each response adds database writes.",
                  )
                )
                  run(async () => {
                    await api(path, "PATCH", { enabled: !state.enabled });
                    show("");
                  });
              }}
            >
              {state.enabled ? "Disable vault" : "Enable vault"}
            </button>
          </div>
          {!!state.enabled && (
            <>
              <p>
                Run the included Python companion on your encrypted disk. Tokens
                expire in 90 days. The device reports progress after its local
                commit.
              </p>
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  const label = new FormData(e.currentTarget).get("label");
                  run(async () => {
                    const r = await api<{ token: string }>(
                      path + "/devices",
                      "POST",
                      { label },
                    );
                    show(r.token);
                  });
                }}
              >
                <input
                  aria-label="Device label"
                  className="grow"
                  name="label"
                  maxLength={48}
                  required
                  placeholder="Device label"
                />
                <button disabled={busy || !!token}>Enroll device</button>
              </form>
              {token && (
                <>
                  <CopyRow label="Device token · shown once" value={token} />
                  <button onClick={() => show("")}>Hide token</button>
                </>
              )}
              {state.devices.map((d) => (
                <div className="row" key={d.id}>
                  <div className="grow">
                    <b>{d.label}</b>
                    <small>
                      {d.expires <= Date.now()
                        ? "Expired"
                        : d.reported
                          ? "Last report " +
                            date(d.reported) +
                            " · " +
                            (state.head - (d.ack || 0)) +
                            " changes behind" +
                            (Date.now() - d.reported > 900000 ? " · stale" : "")
                          : "Awaiting first sync"}
                    </small>
                  </div>
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (confirm("Revoke this device?"))
                        run(async () => {
                          await api(path + "/devices/" + d.id, "DELETE");
                          show("");
                        });
                    }}
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
