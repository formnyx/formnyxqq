import { useState } from "react";
import { evaluate, type Rule } from "../shared/rules";
import { normalize, type Config } from "../shared/form";
export function Rules({
  draft,
  update,
}: {
  draft: Config;
  update: (v: Partial<Config>) => void;
}) {
  const list = draft.rules ?? [];
  const [sample, set] = useState("{}"),
    [preview, show] = useState("");
  const change = (rules: Rule[]) => {
    update({ rules });
    show("");
  };
  function run() {
    try {
      const data = JSON.parse(sample);
      if (!data || Array.isArray(data) || typeof data !== "object")
        throw Error();
      const { payload, errors } = normalize(draft, data, false);
      if (!payload) {
        show(Object.values(errors ?? {}).join(" ") || "Check your sample.");
        return;
      }
      const p = evaluate(list, JSON.parse(payload));
      show(
        "Matched rules · " +
          (p.matched.join(", ") || "None") +
          " · Status · " +
          p.status +
          " · Tags · " +
          (p.tags.join(", ") || "None"),
      );
    } catch {
      show("Use a JSON object with your form field keys.");
    }
  }
  return (
    <div className="stack">
      <h3>Inbox rules</h3>
      <p>
        Rules run in order when a live response arrives. Tags accumulate. The
        last matching status wins.
      </p>
      {list.map((r, i) => {
        const edit = (v: Partial<Rule>) =>
          change(list.map((item, j) => (i === j ? { ...item, ...v } : item)));
        return (
          <div className="panel stack" key={i}>
            <div className="row">
              <b className="grow">Rule {i + 1}</b>
              <button onClick={() => change(list.filter((_, j) => j !== i))}>
                Remove
              </button>
            </div>
            <label>
              When
              <select
                value={r.field}
                onChange={(e) => edit({ field: e.target.value })}
              >
                {draft.fields.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
            <select
              aria-label="Comparison"
              value={r.op}
              onChange={(e) => edit({ op: e.target.value as Rule["op"] })}
            >
              {["equals", "contains", "exists", "above", "below"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            {r.op !== "exists" && (
              <input
                aria-label="Comparison value"
                placeholder="Value"
                maxLength={240}
                value={r.value}
                onChange={(e) => edit({ value: e.target.value })}
              />
            )}
            <label>
              Then
              <select
                value={r.action}
                onChange={(e) =>
                  edit({
                    action: e.target.value as Rule["action"],
                    target:
                      e.target.value === "tag" ? "Follow up" : "in_progress",
                  })
                }
              >
                <option value="tag">Add tag</option>
                <option value="status">Set status</option>
              </select>
            </label>
            {r.action === "tag" ? (
              <input
                aria-label="Tag"
                value={r.target}
                maxLength={32}
                onChange={(e) => edit({ target: e.target.value })}
              />
            ) : (
              <select
                aria-label="New status"
                value={r.target}
                onChange={(e) => edit({ target: e.target.value })}
              >
                {["new", "in_progress", "resolved", "archived"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            )}
          </div>
        );
      })}
      <button
        disabled={!draft.fields.length || list.length >= 20}
        onClick={() =>
          change([
            ...list,
            {
              field: draft.fields[0].key,
              op: "exists",
              value: "",
              action: "tag",
              target: "Follow up",
            },
          ])
        }
      >
        Add rule
      </button>
      <label>
        Sample JSON
        <textarea
          rows={4}
          value={sample}
          onChange={(e) => {
            set(e.target.value);
            show("");
          }}
        />
      </label>
      <button onClick={run}>Dry run</button>
      <p role="status">{preview}</p>
      <small>Runs locally without saving a response or sending an alert.</small>
    </div>
  );
}
