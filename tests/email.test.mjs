import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { notify, seal } from "../worker/provider.ts";
import { emailConfig } from "../worker/email.ts";

const env = { APP_MASTER_KEY: randomBytes(32).toString("base64url") };
const address = { from: "forms@example.org", to: "alerts@example.org" };
const token = "re_" + randomBytes(24).toString("hex");
const resend = { ...address, provider: "resend", token };
const cloudflare = {
  ...address,
  provider: "cloudflare",
  accountId: "a".repeat(32),
  token: randomBytes(20).toString("hex"),
};
const ses = {
  ...address,
  provider: "ses",
  region: "eu-west-1",
  accessKeyId: "AKIA" + "X".repeat(16),
  secretAccessKey: randomBytes(30).toString("base64"),
};
const d = { id: "mailbox", project: "p", channel: "email" };
async function send(config, test = false) {
  const secret = await seal(env.APP_MASTER_KEY, "i", d, JSON.stringify(config));
  return notify(
    env,
    "i",
    { ...d, secret },
    test,
    "delivery-001",
    test ? "1234ABCD" : undefined,
  );
}
function captures(t) {
  const calls = [];
  let response;
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const req = new Request(input, init);
    calls.push({
      url: req.url,
      method: req.method,
      headers: req.headers,
      redirect: req.redirect,
      body: await req.json(),
    });
    if (response instanceof Error) throw response;
    return response.clone();
  });
  return {
    calls,
    reply(value) {
      response = value;
    },
  };
}
test("reject credentials for other providers, header injection, API overrides and unsupported SES regions", () => {
  for (const c of [ses, resend, cloudflare])
    assert.ok(emailConfig.safeParse(c).success);
  for (const c of [
    { ...ses, region: "eu-west-1.example.org" },
    { ...resend, to: "test@example.org\r\nBcc:x@example.org" },
    { ...cloudflare, accountId: "../other" },
    { ...resend, apiUrl: "https://example.org" },
    { ...ses, token },
    { ...resend, token: "unexpected" },
  ])
    assert.equal(emailConfig.safeParse(c).success, false);
});
test("Resend keeps one idempotency key across attempts and requires a provider id", async (t) => {
  const { calls, reply } = captures(t);
  reply(Response.json({ id: "ok" }));
  assert.equal(await send(resend), "accepted");
  reply(Response.json({}));
  assert.equal(await send(resend), "unknown");
  assert.equal(calls.length, 2);
  for (const c of calls) {
    assert.equal(c.url, "https://api.resend.com/emails");
    assert.equal(c.headers.get("authorization"), "Bearer " + token);
    assert.equal(c.headers.get("idempotency-key"), "formnyx/delivery-001");
    assert.equal(c.redirect, "manual");
    assert.deepEqual(c.body.to, [address.to]);
    assert.equal(c.body.from, address.from);
    assert.ok(c.body.html.includes(c.body.text));
  }
});
test("SES uses signed regional SendEmail v2 with one recipient and no built-in retry", async (t) => {
  const { calls, reply } = captures(t);
  reply(Response.json({ MessageId: "ok" }));
  assert.equal(await send(ses, true), "accepted");
  assert.equal(calls.length, 1);
  const c = calls[0];
  assert.equal(
    c.url,
    "https://email.eu-west-1.amazonaws.com/v2/email/outbound-emails",
  );
  assert.equal(c.redirect, "manual");
  assert.equal(c.method, "POST");
  assert.match(
    c.headers.get("authorization"),
    /AWS4-HMAC-SHA256.*eu-west-1\/ses\/aws4_request/,
  );
  assert.deepEqual(c.body.Destination, { ToAddresses: [address.to] });
  assert.equal(c.body.FromEmailAddress, address.from);
  assert.match(c.body.Content.Simple.Body.Text.Data, /1234ABCD/);
  assert.ok(!JSON.stringify(c.body).includes(ses.secretAccessKey));
  reply(new Response("", { status: 503 }));
  assert.equal(await send(ses), "unknown");
  assert.equal(calls.length, 2);
});
test("Cloudflare handles queued, delivered, bounced, suppressed and unrelated recipients", async (t) => {
  const { calls, reply } = captures(t);
  for (const [key, expect] of [
    ["queued", "accepted"],
    ["delivered", "accepted"],
    ["permanent_bounces", "failed"],
    ["suppressed_recipients", "failed"],
  ]) {
    reply(
      Response.json({
        success: true,
        result: { message_id: "ok", [key]: [address.to] },
      }),
    );
    assert.equal(await send(cloudflare), expect);
  }
  reply(
    Response.json({
      success: true,
      result: { message_id: "ok", delivered: ["other@example.org"] },
    }),
  );
  assert.equal(await send(cloudflare), "unknown");
  assert.equal(
    calls[0].url,
    "https://api.cloudflare.com/client/v4/accounts/" +
      cloudflare.accountId +
      "/email/sending/send",
  );
  assert.equal(
    calls[0].headers.get("authorization"),
    "Bearer " + cloudflare.token,
  );
  assert.equal(calls[0].body.to, address.to);
});
test("provider rejection, lost response, throttling and redirects have bounded outcomes", async (t) => {
  const { calls, reply } = captures(t);
  for (const provider of [cloudflare, ses, resend]) {
    for (const [res, expected] of [
      [Response.redirect("https://example.org"), "failed"],
      [new Response("", { status: 403 }), "failed"],
      [
        new Response("", { status: 429, headers: { "retry-after": "32" } }),
        "limited",
      ],
      [new Error("unconfirmed"), "unknown"],
      [new Response("invalid"), "unknown"],
    ]) {
      reply(res);
      assert.equal(await send(provider), expected);
    }
  }
  assert.equal(calls.length, 15);
  assert.ok(calls.every((c) => c.redirect === "manual"));
});
