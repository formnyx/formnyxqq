import { useState } from "react";
import { Check, Copy } from "lucide-react";
export function Brand() {
  return (
    <div className="brand">
      <img src="/icon.svg" width="32" height="32" alt="" />
      Formnyx
    </div>
  );
}
export function CopyRow({ value, label }: { value: string; label: string }) {
  const [done, set] = useState(false),
    [manual, hint] = useState(false);
  return (
    <div>
      <span className="label">{label}</span>
      <div className="copy">
        <input
          onFocus={(e) => e.target.select()}
          aria-label={label}
          value={value}
          readOnly
        />
        <button
          className="icon"
          aria-label={"Copy " + label}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              hint(false);
              set(true);
              setTimeout(() => set(false), 1600);
            } catch {
              hint(true);
            }
          }}
        >
          {done ? <Check /> : <Copy />}
        </button>
      </div>
      {manual && (
        <small role="status">Select the text to copy it manually.</small>
      )}
    </div>
  );
}
