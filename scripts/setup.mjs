import { randomBytes } from "node:crypto";
import { writeFileSync, existsSync } from "node:fs";
if (!existsSync(".dev.vars")) {
  const secret = () => randomBytes(32).toString("base64url");
  writeFileSync(
    ".dev.vars",
    `BOOTSTRAP_SECRET=${secret()}\nAPP_MASTER_KEY=${secret()}\n`,
    { flag: "wx", mode: 0o600 },
  );
  console.log(
    "Local keys created. Read BOOTSTRAP_SECRET in .dev.vars once to claim your local workspace.",
  );
}
