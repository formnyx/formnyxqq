import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, readdirSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import { createServer } from "vite";

import { tmpdir } from "node:os";
// Use a short per-run root so the local mail and SQLite paths also work on Windows.
const dir = mkdtempSync(resolve(tmpdir(), "formnyx-"));
process.env.FORMNYX_TEST_STATE = dir;
const mailDir = resolve(dir, "mail");
mkdirSync(mailDir);
process.env.TEMP = process.env.TMP = process.env.TMPDIR = mailDir;
// Miniflare finishes writing captured mail in waitUntil, after HTTP acceptance.
async function simulatedMessages(count) {
  const read = () =>
    readdirSync(mailDir, { recursive: true })
      .filter((name) => name.endsWith(".txt") && name.includes("email-text"))
      .map((name) => readFileSync(resolve(mailDir, name), "utf8"))
      .filter((text) => text.endsWith("."));
  await expect.poll(() => read().length, { timeout: 8000 }).toBe(count);
  return read();
}
execFileSync(
  process.execPath,
  [
    "node_modules/wrangler/bin/wrangler.js",
    "d1",
    "migrations",
    "apply",
    "DB",
    "--local",
    "--persist-to",
    dir,
  ],
  { stdio: "pipe" },
);
const port = 5273,
  base = "http://127.0.0.1:" + port;
const server = await createServer({
  server: { host: "127.0.0.1", port, strictPort: true },
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || undefined,
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1366, height: 880 },
  });
  page.setDefaultTimeout(18000);
  page.on("pageerror", (e) => console.log("Page error", e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname);
  });
  function privateSetupCode() {
    for (const name of readdirSync(dir, { recursive: true })) {
      if (!name.endsWith(".sqlite")) continue;
      const db = new DatabaseSync(resolve(dir, name), { readOnly: true });
      try {
        if (
          db
            .prepare(
              "SELECT name FROM sqlite_master WHERE name='formnyx_setup'",
            )
            .get()
        )
          return db.prepare("SELECT code FROM formnyx_setup").get()?.code;
      } finally {
        db.close();
      }
    }
    throw Error("Missing local D1 setup table");
  }
  const password = randomBytes(24).toString("hex");
  const email = "owner@example.org";
  const click = async (name) =>
    page.getByRole("button", { name, exact: true }).click();
  async function readiness(ready) {
    const response = await fetch(base + "/healthz");
    assert.equal(response.status, ready ? 200 : 503);
    assert.deepEqual(await response.json(), { ready });
  }
  await readiness(true);
  async function capture(name, mobile = false) {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect.getTiming().iterations === 1)
          .map((a) => a.finished.catch(() => {})),
      );
    });
    await page.screenshot({ path: dir + "/" + name + ".png" });
    if (!mobile) return;
    for (const width of [320, 390, 768, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      if (width === 390)
        await page.screenshot({ path: dir + "/" + name + "-mobile.png" });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      assert.ok(
        overflow <= 0,
        name + " overflows by " + overflow + "px at " + width,
      );
    }
    await page.setViewportSize({ width: 1366, height: 880 });
  }
  await page.goto(base);
  console.log(
    "Status",
    await (await fetch(base + "/api/v1/setup/status")).text(),
  );
  await page.getByLabel("Owner code").waitFor();
  await capture("setup", true);
  const proof = privateSetupCode();
  assert.ok(proof && !(await page.content()).includes(proof));
  await page.getByLabel("Owner code").fill(proof);
  await page.getByLabel("Your name").fill("Test Owner");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(password);
  await click("Create workspace");
  await page.getByText("No forms yet").waitFor();
  await readiness(true);
  assert.equal(privateSetupCode(), undefined);
  console.log("One-time owner code, claim, cleanup and login passed");
  await capture("dashboard", true);
  await click("New project");
  await page.getByLabel("Project name").waitFor();
  await click("Cancel");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.keyboard.press("Control+k");
  await page.getByLabel("Search workspace").fill("analytic");
  await page.getByLabel("Search workspace").press("Enter");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await page.getByRole("heading", { name: "Analytics", exact: true }).waitFor();
  await click("Forms");
  await click("New form");
  await page.getByRole("button", { name: /Contact/ }).click();
  await click("Mobile preview");
  await expect(page.locator(".paper")).toHaveCSS("max-width", "375px");
  await click("Desktop preview");
  await click("Publish");
  await page.getByLabel("Hosted link", { exact: true }).waitFor();
  const hosted = await page
    .getByLabel("Hosted link", { exact: true })
    .inputValue();
  const endpoint = await page
    .getByLabel("POST endpoint", { exact: true })
    .inputValue();
  await capture("studio", true);
  const publicPage = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  await publicPage.goto(hosted);
  await publicPage.getByLabel("Full name").fill("Test sender");
  await publicPage.getByLabel("Email address").fill("sender@example.org");
  await publicPage.getByLabel("Message").fill("Hello from the browser");
  await publicPage.getByRole("button").click();
  await publicPage.getByText("Thank you").waitFor();
  console.log("No-JS mobile submission passed");
  const data = { name: "Retry", email: "retry@example.org", message: "Hello" };
  const key = crypto.randomUUID();
  const send = (payload = data) =>
    fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": key },
      body: JSON.stringify(payload),
    });
  const results = await Promise.all(Array.from({ length: 20 }, () => send()));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(results.filter((r) => r.status === 200).length, 19);
  const ids = new Set(
    await Promise.all(results.map(async (r) => (await r.json()).id)),
  );
  assert.equal(ids.size, 1);
  assert.equal((await send({ ...data, name: "Conflict" })).status, 409);
  console.log("20 concurrent retries and conflict passed");
  await click("Forms");
  await page.getByLabel("Find a form").fill("no matches");
  await click("Clear filters");
  await page.getByRole("button", { name: "Open studio" }).waitFor();
  await capture("forms", true);
  await click("Inbox");
  await page.locator(".entry").first().waitFor();
  await capture("inbox", true);
  await page.locator(".entry").getByText("Retry", { exact: true }).click();
  page.on("dialog", (d) => d.accept());
  await click("Move to trash");
  await page
    .locator(".entry")
    .getByText("Retry", { exact: true })
    .waitFor({ state: "hidden" });
  assert.equal((await send()).status, 410);
  await page.getByLabel("View", { exact: true }).selectOption("trash");
  await page.locator(".entry").getByText("Retry", { exact: true }).click();
  await click("Restore response");
  await page
    .locator(".entry")
    .getByText("Retry", { exact: true })
    .waitFor({ state: "hidden" });
  assert.equal((await send()).status, 200);
  console.log("Trash, tombstone and restore passed");
  const ctx = page.context().request;
  const path = base + "/api/v1";
  const request = (uri, data) =>
    ctx.post(path + uri, { headers: { Origin: base }, data });
  const project = (await (await ctx.get(path + "/me")).json()).projects[0].id;
  const invites = "/projects/" + project + "/invitations";
  const cancelled = await (
    await request("/projects/" + project + "/members", { role: "manager" })
  ).json();
  const issued = (await (await ctx.get(path + invites)).json()).items[0];
  assert.equal(
    (
      await ctx.delete(path + invites + "/" + issued.id, {
        headers: { Origin: base },
      })
    ).status(),
    200,
  );
  assert.equal(
    (
      await request("/auth/join", {
        email: "cancelled@example.org",
        password,
        proof: cancelled.link.split("#")[1],
      })
    ).status(),
    403,
  );
  console.log("Invitation revocation before account creation passed");
  const invite = await (
    await request("/projects/" + project + "/members", { role: "viewer" })
  ).json();
  const token = invite.link.split("#")[1];
  const other = await browser.newContext();
  const post = (uri, data) =>
    other.request.post(path + uri, { headers: { Origin: base }, data });
  const member = { email: "viewer@example.org", password };
  assert.equal(
    (await post("/auth/join", { ...member, proof: token })).status(),
    201,
  );
  assert.equal((await post("/auth/login", member)).status(), 200);
  assert.equal((await post("/invitations/accept", { token })).status(), 200);
  const viewer = await (await other.request.get(path + "/me")).json();
  const projectPath = "/projects/" + project;
  assert.equal(
    (await other.request.get(path + projectPath + "/export")).status(),
    404,
  );
  assert.equal(
    (
      await (
        await other.request.get(path + projectPath + "/submissions")
      ).json()
    ).items.length,
    2,
  );
  assert.equal(
    (
      await ctx.delete(path + projectPath + "/members/" + viewer.user, {
        headers: { Origin: base },
      })
    ).status(),
    200,
  );
  assert.equal(
    (
      await (
        await other.request.get(path + projectPath + "/submissions")
      ).json()
    ).items.length,
    0,
  );
  console.log("Viewer export denial and immediate revocation passed");
  const org = (await (await ctx.get(path + "/me")).json()).projects[0].org;
  const orgVault = "/organizations/" + org + "/vault";
  const headers = { Origin: base };
  assert.equal(
    (
      await ctx.patch(path + orgVault, { data: { enabled: true }, headers })
    ).status(),
    200,
  );
  const device = await (
    await request(orgVault + "/devices", { label: "Browser test" })
  ).json();
  const bearer = { Authorization: "Bearer " + device.token };
  const vault = async (route, data) =>
    fetch(path + "/vault/" + route, {
      headers: { ...bearer, "Content-Type": "application/json" },
      method: data ? "POST" : "GET",
      body: data ? JSON.stringify(data) : undefined,
    });
  const state = await (await vault("state")).json();
  assert.equal(state.orgId, org);
  const original = await (
    await vault("baseline?epoch=" + state.epoch + "&startHead=0")
  ).json();
  assert.equal(original.items.length, 2);
  const form = (await (await ctx.get(path + projectPath + "/forms")).json())
    .items[0];
  assert.equal(
    (await request("/forms/" + form.id + "/test-submissions", data)).status(),
    201,
  );
  const sendNew = () =>
    fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": "vault-test-retry-0001",
      },
      body: JSON.stringify(data),
    });
  assert.equal((await sendNew()).status, 201);
  assert.equal((await sendNew()).status, 200);
  assert.equal((await (await vault("state")).json()).head, "1");
  const changes = await (
    await vault("changes?epoch=" + state.epoch + "&after=0&through=1")
  ).json();
  assert.equal(changes.items[0].response.fields.name, "Retry");
  assert.equal(
    (
      await vault("ack", {
        epoch: state.epoch,
        seq: "1",
        baselineComplete: true,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await vault("ack", {
        epoch: state.epoch,
        seq: "0",
        baselineComplete: true,
      })
    ).status,
    409,
  );
  assert.equal(
    (await vault("changes?epoch=invalid&after=0&through=1")).status,
    409,
  );
  assert.equal(
    (
      await ctx.delete(path + orgVault + "/devices/" + device.id, { headers })
    ).status(),
    200,
  );
  assert.equal((await vault("state")).status, 401);
  console.log(
    "Vault baseline, delta, test exclusion, duplicate, acknowledgement and revocation passed",
  );
  const retryPage = await browser.newPage();
  await retryPage.goto(hosted);
  const nonces = [];
  await retryPage.route(endpoint, async (route) => {
    nonces.push(
      new URLSearchParams(route.request().postData()).get("_form_nonce"),
    );
    const r = await route.fetch();
    if (nonces.length === 1) {
      assert.equal(r.status(), 201);
      await route.abort("failed");
    } else {
      assert.equal(r.status(), 200);
      await route.fulfill({ response: r });
    }
  });
  await retryPage.getByLabel("Full name").fill("Lost receipt");
  await retryPage.getByLabel("Email address").fill("retry@example.org");
  await retryPage.getByLabel("Message").fill("Retry this response");
  await retryPage.getByRole("button", { name: "Send message" }).click();
  await retryPage
    .getByText("Thanks for reaching out.")
    .waitFor({ timeout: 10000 });
  assert.equal(nonces.length, 2);
  assert.ok(nonces[0] && nonces[0] === nonces[1]);
  console.log("Dropped successful response retried with same nonce");
  const current = await (await ctx.get(path + "/forms/" + form.id)).json();
  const rules = [
    {
      field: "message",
      op: "contains",
      value: "Hello",
      action: "tag",
      target: "Follow up",
    },
    {
      field: "name",
      op: "equals",
      value: "Retry",
      action: "status",
      target: "in_progress",
    },
  ];
  const patch = await ctx.patch(path + "/forms/" + form.id, {
    headers: { ...headers, "If-Match": '"' + current.rev + '"' },
    data: { ...current.draft, rules },
  });
  assert.equal(patch.status(), 200);
  const published = await ctx.post(path + "/forms/" + form.id + "/publish", {
    headers: { ...headers, "If-Match": '"' + (current.rev + 1) + '"' },
    data: {},
  });
  assert.equal(published.status(), 200);
  assert.equal((await send()).status, 200);
  const fromRule = await sendFresh();
  async function sendFresh() {
    return fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
  }
  assert.equal(fromRule.status, 201);
  const filtered = await (
    await ctx.get(
      path + projectPath + "/submissions?tag=Follow%20up&status=in_progress",
    )
  ).json();
  assert.equal(filtered.items.length, 1);
  assert.equal(filtered.items[0].id, (await fromRule.json()).id);
  const latest = async () =>
    (await (await ctx.get(path + projectPath + "/submissions")).json()).items;
  const firstTwo = (await latest())
    .slice(0, 2)
    .map(({ id, rev }) => ({ id, rev }));
  const bulk = (items) =>
    request(projectPath + "/bulk", { items, status: "resolved" });
  const stale = structuredClone(firstTwo);
  stale[0].rev++;
  assert.equal((await bulk(stale)).status(), 409);
  assert.equal((await latest())[1].rev, firstTwo[1].rev);
  assert.equal((await bulk(firstTwo)).status(), 200);
  assert.ok((await latest()).slice(0, 2).every((x) => x.status === "resolved"));
  const alerts = await (
    await ctx.get(path + projectPath + "/notifications")
  ).json();
  assert.equal(alerts.history.length, 0);
  assert.equal(alerts.available.email, true);
  assert.equal(alerts.available.native, true);
  assert.deepEqual(alerts.targets, []);
  const notifications = projectPath + "/notifications";
  const settings = async () =>
    await (await ctx.get(path + notifications)).json();
  const fake = "re_" + randomBytes(24).toString("hex");
  const recipient = "team@example.org";
  const config = {
    provider: "resend",
    from: "sender@example.org",
    to: recipient,
    token: fake,
  };
  assert.equal(
    (await post(notifications, { channel: "email", config })).status(),
    409,
  );
  assert.equal(
    (
      await request(notifications, {
        channel: "email",
        config: { ...config, to: "x@example.org\r\nCc: somebody@example.org" },
      })
    ).status(),
    422,
  );
  assert.equal(
    (
      await request(notifications, {
        channel: "email",
        config: { ...config, endpoint: "https://example.org" },
      })
    ).status(),
    422,
  );
  const draft = await request(notifications, { channel: "email", config });
  assert.equal(draft.status(), 201);
  const target = notifications + "/" + (await draft.json()).id;
  const masked = await settings();
  assert.equal(masked.targets[0].provider, "resend");
  assert.ok(
    !JSON.stringify(masked).includes(fake) &&
      !JSON.stringify(masked).includes(recipient),
  );
  assert.equal(
    (await request(target + "/enable", { code: "WRONG" })).status(),
    409,
  );
  assert.equal((await request(target + "/disable", {})).status(), 200);
  // Never contact a remote provider. Exercise throttling and lockout on the local binding.
  const locked = await request(notifications, {
    channel: "email",
    config: { provider: "native", from: "alerts@example.org", to: recipient },
  });
  assert.equal(locked.status(), 201);
  const lockedPath = notifications + "/" + (await locked.json()).id;
  assert.equal((await request(lockedPath + "/test", {})).status(), 200);
  const first = await simulatedMessages(1);
  const firstCode = first[0].match(/code is ([A-F0-9]{8})/i)?.[1];
  assert.ok(firstCode);
  assert.equal((await request(lockedPath + "/test", {})).status(), 409);
  for (let i = 0; i < 5; i++)
    assert.equal(
      (await request(lockedPath + "/enable", { code: "incorrect" })).status(),
      409,
    );
  assert.equal(
    (await request(lockedPath + "/enable", { code: firstCode })).status(),
    409,
  );
  assert.equal((await request(lockedPath + "/disable", {})).status(), 200);
  assert.deepEqual((await settings()).targets, []);
  await click("Alerts");
  await page.getByRole("button", { name: "Amazon SES" }).waitFor();
  await capture("providers", true);
  await click("Amazon SES");
  await page.getByLabel("AWS region").selectOption("eu-west-1");
  await click("Resend");
  await page.getByLabel("Resend API key").waitFor();
  await click("Cloudflare Email");
  await page.getByLabel("Sender address").fill("alerts@example.org");
  await page.getByLabel("Recipient address").fill(recipient);
  await capture("alerts");
  await click("Save email settings");
  await click("Send verification email");
  await page.getByLabel("Verification code").waitFor({ timeout: 6000 });
  const code = (await simulatedMessages(2))
    .filter((text) => !first.includes(text))
    .join("")
    .match(/code is ([A-F0-9]{8})/i)?.[1];
  if (!code)
    throw new Error(
      "No simulated message captured in the disposable mail directory.",
    );
  const mail = notifications + "/" + (await settings()).targets[0].id;
  assert.equal(
    (await request(mail + "/enable", { code: "invalid" })).status(),
    409,
  );
  await page.getByLabel("Verification code").fill(code);
  await click("Verify and enable");
  await page.getByText("Active", { exact: true }).waitFor();
  assert.equal((await request(mail + "/enable", { code })).status(), 409);
  assert.equal(
    (await request("/forms/" + form.id + "/test-submissions", data)).status(),
    201,
  );
  assert.equal((await settings()).history.length, 0);
  assert.equal((await sendFresh()).status, 201);
  for (let tries = 0; tries < 30; tries++) {
    if ((await settings()).history[0]?.state === "accepted") break;
    await new Promise((r) => setTimeout(r, 500));
  }
  const history = (await settings()).history;
  assert.equal(history.length, 1);
  assert.equal(history[0].state, "accepted");
  const messages = await simulatedMessages(3);
  assert.equal(messages.length, 3);
  assert.ok(!messages.join("").includes(data.email));
  await click("Disconnect email");
  await page.getByRole("button", { name: "Save email settings" }).waitFor();
  assert.equal((await sendFresh()).status, 201);
  assert.equal((await settings()).history.length, 1);
  console.log(
    "Email setup, mailbox verification, immediate queue delivery and disconnection passed",
  );
  console.log(
    "Rule revision, tag filter, atomic bulk update and disabled alerts passed",
  );
  const freeze = await request("/settings/kit/start", {
    confirm: "Pause intake for backup",
  });
  assert.equal(freeze.status(), 201);
  await readiness(false);
  const permit = await freeze.json();
  const kitHeaders = { Authorization: "Bearer " + permit.token };
  const kitUrl = path + "/kit/";
  const metadata = await (
    await fetch(kitUrl + "manifest", { headers: kitHeaders })
  ).json();
  assert.equal(metadata.exportId, permit.exportId);
  assert.equal(metadata.counts.user, 2);
  assert.equal(metadata.schemaVersion, 10);
  assert.equal(
    (await fetch(kitUrl + "page/email_confirmations", { headers: kitHeaders }))
      .status,
    404,
  );
  const savedTargets = await (
    await fetch(kitUrl + "page/destinations", { headers: kitHeaders })
  ).json();
  assert.ok(
    savedTargets.items.length > 0 &&
      savedTargets.items.every((x) => !("secret" in x)),
  );
  assert.equal((await sendFresh()).status, 503);
  assert.equal(
    (await fetch(kitUrl + "page/account", { headers: kitHeaders })).status,
    404,
  );
  const users = await (
    await fetch(kitUrl + "page/user", { headers: kitHeaders })
  ).json();
  assert.equal(users.items.length, 2);
  assert.deepEqual(Object.keys(users.items[0]).sort(), [
    "cursor",
    "email",
    "id",
    "name",
  ]);
  assert.equal(
    (await fetch(kitUrl + "end", { method: "POST", headers: kitHeaders }))
      .status,
    200,
  );
  assert.equal(
    (await fetch(kitUrl + "manifest", { headers: kitHeaders })).status,
    401,
  );
  await readiness(true);
  assert.equal((await send()).status, 200);
  console.log(
    "Owner export freeze, secret exclusion, release and token retirement passed",
  );
  const second = await browser.newContext();
  const accountCall = (uri, data) =>
    second.request.post(path + uri, { headers, data });
  assert.equal(
    (await accountCall("/auth/login", { email, password })).status(),
    200,
  );
  assert.equal((await request("/account/revoke-others", {})).status(), 200);
  assert.equal((await second.request.get(path + "/me")).status(), 401);
  const recovery = await request("/account/recovery", {});
  assert.equal(recovery.status(), 201);
  const reset = {
    email,
    password: randomBytes(24).toString("hex"),
    proof: (await recovery.json()).proof,
  };
  assert.equal((await accountCall("/auth/recover", reset)).status(), 200);
  assert.equal((await ctx.get(path + "/me")).status(), 401);
  assert.equal((await accountCall("/auth/recover", reset)).status(), 403);
  assert.equal(
    (await accountCall("/auth/login", { email, password })).status(),
    401,
  );
  assert.equal(
    (
      await accountCall("/auth/login", { email, password: reset.password })
    ).status(),
    200,
  );
  console.log(
    "Second device sign-out, one-time recovery and password change passed",
  );
} finally {
  await browser?.close();
  await server.close();
  console.log("Disposable state and screenshots:", dir);
}
