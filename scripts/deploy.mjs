import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

// All operations use the same built configuration, including the name selected
// in Deploy to Cloudflare. Never fall back to the original template's Worker.
function builtConfig() {
  const file = ".wrangler/deploy/config.json";
  const { configPath } = JSON.parse(readFileSync(file, "utf8"));
  return resolve(dirname(file), configPath);
}

function wrangler(config) {
  return (args, capture = false) => {
    const result = spawnSync(
      process.execPath,
      ["node_modules/wrangler/bin/wrangler.js", ...args, "--config", config],
      {
        encoding: "utf8",
        stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
        env: { ...process.env, NO_COLOR: "1", WRANGLER_HIDE_BANNER: "true" },
      },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) {
      // Wrangler 4.176.2 returns a distinct error for a Worker not yet created.
      // Authorization, configuration and network failures must never rotate keys.
      if (
        args[0] === "secret" &&
        /Worker "[a-zA-Z0-9_-]+" not found\./.test(result.stderr) &&
        result.stderr.includes("If this is a new Worker")
      )
        return [];
      if (capture) console.error(result.stderr);
      throw Error(
        "Wrangler " +
          args[0] +
          " failed. Check the deployment target and permissions.",
      );
    }
    if (capture) return JSON.parse(result.stdout);
  };
}

export function deploy(run) {
  run(["d1", "migrations", "apply", "DB", "--remote"]);
  function hasMaster() {
    const bindings = run(["secret", "list", "--format", "json"], true);
    if (
      !Array.isArray(bindings) ||
      !bindings.every((b) => typeof b?.name === "string")
    )
      throw Error(
        "Cannot verify Worker secrets. Stopping without changes to keys.",
      );
    if (bindings.some((b) => b.name === "APP_MASTER_KEY")) return true;
    if (bindings.length)
      throw Error(
        "Existing Worker has secrets but no APP_MASTER_KEY. Check the target and restore the original key.",
      );
    return false;
  }
  const publish = ["deploy", "--keep-vars"];
  if (hasMaster()) return run(publish);

  // A claimed database must never be given a replacement key. On failure the
  // lease expires so another build can recover without manual database edits.
  const lease = run(
    [
      "d1",
      "execute",
      "DB",
      "--remote",
      "--json",
      "--command",
      "UPDATE installation SET provision_until=unixepoch()+900 WHERE id=1 AND owner IS NULL AND key_check IS NULL AND maintenance=0 AND coalesce(provision_until,0)<=unixepoch() RETURNING id",
    ],
    true,
  );
  if (lease?.[0]?.success !== true || lease[0].results?.[0]?.id !== 1)
    throw Error(
      "Cannot initialize keys. Check for a deployment in progress or an existing installation missing its original master key.",
    );
  if (hasMaster()) return run(publish);

  const dir = mkdtempSync(join(tmpdir(), "formnyx-deploy-"));
  const file = join(dir, "secrets.json");
  try {
    const key = () => randomBytes(32).toString("base64url");
    writeFileSync(
      file,
      JSON.stringify({ APP_MASTER_KEY: key(), FORMNYX_SETUP_KEY: key() }),
      { flag: "wx", mode: 0o600 },
    );
    run([...publish, "--secrets-file", file]);
    console.log(
      "Open the deployed site to verify ownership and create your account.",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== "--config"))
    throw Error("Expected --config <built Worker configuration>");
  deploy(wrangler(args[1] || builtConfig()));
}
