import { test } from "node:test";
import assert from "node:assert/strict";
import { notify, seal, hook } from "../worker/provider.ts";
import { randomBytes } from "node:crypto";
const env = {
  ENABLE_SLACK: "true",
  APP_MASTER_KEY: randomBytes(32).toString("base64url"),
};
const url =
  "https://hooks.slack.com/services/" +
  ["T", "B", "S"].map((c) => c.repeat(24)).join("/");
const d = { project: "p", id: "dest", channel: "slack" };
const sealed = await seal(env.APP_MASTER_KEY, "i", d, url);
const target = { ...d, secret: sealed };
test("only the fixed Slack path can be used", () => {
  assert.equal(hook.safeParse(url).success, true);
  for (const x of [
    url + "?x",
    url + "#x",
    url.replace(".com/", ".com.example.org/"),
    url.replace("https", "http"),
  ])
    assert.equal(hook.safeParse(x).success, false);
});
test("credential scoped to project and installation, redirects never followed", async (t) => {
  let calls = 0,
    result = 200;
  t.mock.method(globalThis, "fetch", async (path, options) => {
    calls++;
    assert.equal(path, url);
    assert.equal(options.redirect, "manual");
    assert.deepEqual(Object.keys(JSON.parse(options.body)), ["text"]);
    return new Response("ok", { status: result });
  });
  assert.equal(
    await notify(env, "i", { ...target, project: "x" }, false),
    "failed",
  );
  assert.equal(await notify(env, "x", target, false), "failed");
  assert.equal(calls, 0);
  assert.equal(await notify(env, "i", target, false), "accepted");
  result = 302;
  assert.equal(await notify(env, "i", target, false), "failed");
  result = 500;
  assert.equal(await notify(env, "i", target, false), "unknown");
  result = 429;
  assert.equal(await notify(env, "i", target, false), "limited");
  assert.equal(calls, 4);
});
test("email sends only to the tested address pair", async () => {
  let calls = 0;
  const e = {
    ...env,
    EMAIL_FROM: "form@example.org",
    EMAIL_TO: "test@example.org",
    EMAIL: {
      send: async (m) => {
        calls++;
        assert.equal(m.to, "test@example.org");
        return { messageId: "ok" };
      },
    },
  };
  const draft = { ...d, channel: "email" };
  const dest = {
    ...draft,
    secret: await seal(
      e.APP_MASTER_KEY,
      "i",
      draft,
      JSON.stringify([e.EMAIL_FROM, e.EMAIL_TO]),
    ),
  };
  assert.equal(await notify(e, "i", dest, true), "accepted");
  e.EMAIL_TO = "other@example.org";
  assert.equal(await notify(e, "i", dest, false), "failed");
  assert.equal(calls, 1);
});
