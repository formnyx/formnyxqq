import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { createServer } from "vite";

test("readiness agrees with setup, migrations and the claimed origin and key", async (t) => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { app } = await server.ssrLoadModule("/worker/index.ts");
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const key = () => randomBytes(32).toString("base64url");
  const env = {
    APP_MASTER_KEY: key(),
    AUTH_RATE: { limit: async () => ({ success: true }) },
    DB: {
      prepare(text) {
        const sql = db.prepare(text);
        return {
          bind: (...params) => ({
            first: () => sql.get(...params),
            run: () => sql.run(...params),
          }),
          run: () => sql.all(),
        };
      },
    },
  };
  const origin = "https://forms.example.org";
  async function check(ready) {
    const health = await app.request(origin + "/healthz", {}, env);
    assert.equal(health.status, ready ? 200 : 503);
    assert.deepEqual(await health.json(), { ready });
    const setup = await app.request(origin + "/api/v1/setup/status", {}, env);
    assert.equal(setup.status, ready ? 200 : 503);
  }
  const apply = (name) => db.exec(readFileSync("migrations/" + name, "utf8"));
  const files = readdirSync("migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const latest = files.pop();
  files.forEach(apply);
  env.BOOTSTRAP_SECRET = key();
  await check(false);
  apply(latest);
  await check(true);
  delete env.BOOTSTRAP_SECRET;
  await check(false);
  env.BOOTSTRAP_SECRET = env.APP_MASTER_KEY;
  await check(false);
  env.BOOTSTRAP_SECRET = "invalid";
  await check(false);
  env.BOOTSTRAP_SECRET = key();
  const master = env.APP_MASTER_KEY;
  env.APP_MASTER_KEY = "invalid";
  await check(false);
  env.APP_MASTER_KEY = master;
  const code = () => db.prepare("SELECT code FROM formnyx_setup").get()?.code;
  const status = async () => {
    const response = await app.request(
      origin + "/api/v1/setup/status",
      {},
      env,
    );
    assert.equal(response.headers.get("cache-control"), "no-store");
    return await response.json();
  };
  const denied = async (proof) => {
    const response = await app.request(
      origin + "/api/v1/setup/claim",
      {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({
          proof,
          email: "example@example.org",
          password: key(),
        }),
      },
      env,
    );
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.code, "INVALID_PROOF");
  };
  assert.equal((await status()).ownerCode, false);
  assert.equal(code(), undefined);
  delete env.BOOTSTRAP_SECRET;
  env.FORMNYX_SETUP_KEY = env.APP_MASTER_KEY;
  await check(false);
  env.FORMNYX_SETUP_KEY = key();
  const unclaimed = { claimed: false, staging: false, ownerCode: true };
  assert.deepEqual(await status(), unclaimed);
  const first = code();
  assert.match(first, /^[A-F0-9]{24}$/);
  assert.deepEqual(await status(), unclaimed);
  assert.equal(code(), first);
  await denied(env.FORMNYX_SETUP_KEY);
  await denied(env.APP_MASTER_KEY);
  await denied("0".repeat(24));
  db.exec("UPDATE formnyx_setup SET expires_at=0");
  await denied(first);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(await status(), unclaimed);
  assert.notEqual(code(), first);
  await denied(first);
  const { hash } = await server.ssrLoadModule("/worker/core.ts");
  const { instance } = db.prepare("SELECT instance FROM installation").get();
  db.prepare("UPDATE installation SET owner='owner',origin=?,key_check=?").run(
    origin,
    await hash("key/" + instance + "/" + master),
  );
  assert.equal(code(), undefined);
  assert.deepEqual(await status(), {
    claimed: true,
    staging: false,
    ownerCode: false,
  });
  assert.equal(code(), undefined);
  await denied(first);
  delete env.FORMNYX_SETUP_KEY;
  await check(true);
  env.APP_MASTER_KEY = key();
  await check(false);
  env.APP_MASTER_KEY = master;
  db.exec("UPDATE installation SET origin='https://other.example.org'");
  await check(false);
});
