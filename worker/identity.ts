import { createHmac, timingSafeEqual } from "node:crypto";
import { betterAuth } from "better-auth";
import { z } from "zod";
import {
  fresh,
  randomId,
  changed,
  body,
  hash,
  sql,
  Problem,
  uuid,
  ready,
  type C,
  type Runtime,
} from "./core";
import { Hono } from "hono";
import { utf8 } from "../shared/form";

declare global {
  interface Env {
    BOOTSTRAP_SECRET: string;
    APP_MASTER_KEY: string;
    FORMNYX_SETUP_KEY?: string;
    STAGING?: string;
  }
}
const valid = (s: string) =>
  typeof s === "string" && /^[A-Za-z0-9_-]{43}$/.test(s);
const equal = (a: string, b: string) =>
  valid(a) && valid(b) && timingSafeEqual(utf8.encode(a), utf8.encode(b));
const setupKey = (env: Env) =>
  env.FORMNYX_SETUP_KEY ?? env.BOOTSTRAP_SECRET ?? "";

// Only the D1 operator can read this short-lived code. Sign it so replacing a
// row in the database cannot choose an arbitrary owner proof.
function ownerCode(c: C, expiresAt: number) {
  return createHmac("sha256", c.env.FORMNYX_SETUP_KEY!)
    .update(JSON.stringify(["formnyx/owner/v1", c.get("instance"), expiresAt]))
    .digest("hex")
    .slice(0, 24)
    .toUpperCase();
}
async function expiry(c: C) {
  const row = await sql(
    c,
    "SELECT expires_at FROM formnyx_setup WHERE id=1",
  ).first<{ expires_at: number }>();
  return row?.expires_at ?? 0;
}
async function issueOwnerCode(c: C) {
  const now = Date.now();
  if ((await expiry(c)) > now) return;
  const until = now + 15 * 60 * 1000;
  await sql(
    c,
    `INSERT INTO formnyx_setup(id,code,expires_at)
    SELECT 1,?,? FROM installation WHERE id=1 AND owner IS NULL AND maintenance=0
    ON CONFLICT(id) DO UPDATE SET code=excluded.code, expires_at=excluded.expires_at
    WHERE formnyx_setup.expires_at<=?`,
    ownerCode(c, until),
    until,
    now,
  ).run();
}
async function validOwnerProof(c: C, proof: string) {
  if (!c.env.FORMNYX_SETUP_KEY)
    return equal(proof, c.env.BOOTSTRAP_SECRET || "");
  const code = proof.trim();
  if (!/^[a-fA-F0-9]{24}$/.test(code)) return false;
  const until = await expiry(c);
  return (
    until > Date.now() &&
    timingSafeEqual(
      utf8.encode(code.toUpperCase()),
      utf8.encode(ownerCode(c, until)),
    )
  );
}
const login = z
  .object({
    email: z.email().max(254),
    password: z.string().min(12).max(128),
    name: z.string().trim().min(1).max(80).optional(),
    proof: z.string().max(128).optional(),
  })
  .strict();

async function auth(c: C, reset?: (user: string, token: string) => void) {
  const material = await crypto.subtle.importKey(
    "raw",
    utf8.encode(c.env.APP_MASTER_KEY),
    "HKDF",
    false,
    ["deriveBits"],
  );
  const secret = btoa(
    String.fromCharCode(
      ...new Uint8Array(
        await crypto.subtle.deriveBits(
          {
            name: "HKDF",
            hash: "SHA-256",
            salt: utf8.encode(c.get("instance")),
            info: utf8.encode("formnyx/session/v1"),
          },
          material,
          256,
        ),
      ),
    ),
  );
  return betterAuth({
    database: c.env.DB,
    secret,
    baseURL: new URL(c.req.url).origin,
    basePath: "/api/v1/auth",
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      autoSignIn: false,
      resetPasswordTokenExpiresIn: 300,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: reset
        ? async ({ user, token }) => reset(user.id, token)
        : undefined,
    },
    session: { expiresIn: 604800, updateAge: 86400 },
    advanced: {
      ipAddress: { disableIpTracking: true },
      useSecureCookies: c.req.url.startsWith("https:"),
    },
  });
}
export async function checkInstallation(c: C) {
  const origin = new URL(c.req.url).origin;
  const row = await sql(
    c,
    "SELECT instance, owner, maintenance, origin, key_check FROM installation WHERE id=1",
  ).first<{
    owner: string | null;
    maintenance: number;
    instance: string;
    key_check: string;
    origin: string;
  }>();
  if (!row || row.maintenance || !valid(c.env.APP_MASTER_KEY))
    throw new Problem(503, "INSTALLATION_UNAVAILABLE");
  if (row.owner) {
    if (
      row.origin !== origin ||
      (await hash("key/" + row.instance + "/" + c.env.APP_MASTER_KEY)) !==
        row.key_check
    )
      throw new Problem(503, "INSTALLATION_MISMATCH");
  } else if (
    !valid(setupKey(c.env)) ||
    equal(setupKey(c.env), c.env.APP_MASTER_KEY)
  )
    throw new Problem(503, "SETUP_REQUIRED");
  // Verify the current schema before the first claim and during readiness probes.
  if (!row.owner || c.req.path === "/healthz")
    await c.env.DB.prepare("SELECT code FROM formnyx_setup LIMIT 0").run();
  return row;
}
export const api = new Hono<Runtime>();
api.use("*", async (c, next) => {
  const origin = new URL(c.req.url).origin;
  if (c.req.method !== "GET" && c.req.header("origin") !== origin)
    throw new Problem(403, "ORIGIN_DENIED");
  const row = await checkInstallation(c);
  c.set("instance", row.instance);
  c.set("owner", row.owner);
  if (c.req.path.includes("/auth/") || c.req.path.endsWith("/setup/claim")) {
    const { success } = await c.env.AUTH_RATE.limit({
      key: row.instance + ":" + (c.req.header("cf-connecting-ip") || "local"),
    });
    if (!success) throw new Problem(429, "RATE_LIMITED");
  }
  await next();
});
api.get("/setup/status", async (c) => {
  const claimed = !!c.get("owner");
  const ownerCode = !claimed && !!c.env.FORMNYX_SETUP_KEY;
  if (ownerCode) await issueOwnerCode(c);
  c.header("Cache-Control", "no-store");
  return c.json({ claimed, staging: c.env.STAGING === "true", ownerCode });
});
api.post("/setup/claim", async (c) => {
  const data = login.parse(await body(c));
  if (c.get("owner") || !(await validOwnerProof(c, data.proof || "")))
    throw new Problem(
      403,
      "INVALID_PROOF",
      c.env.FORMNYX_SETUP_KEY
        ? "Incorrect or expired owner code. Refresh this page and copy the latest code from Cloudflare D1."
        : "Check your bootstrap secret and try again.",
    );
  const now = Date.now();
  const reserved = await sql(
    c,
    `UPDATE installation SET claim_email=?,claim_until=? WHERE owner IS NULL AND ${ready} AND (claim_email IS NULL OR claim_until<=? OR claim_email=?)`,
    data.email.toLowerCase(),
    now + 900000,
    now,
    data.email.toLowerCase(),
  ).run();
  if (!reserved.meta.changes) throw new Problem(409, "CLAIM_IN_PROGRESS");
  const a = await auth(c);
  // A retry after account creation must still authenticate with the same password.
  if (
    !(await sql(
      c,
      "SELECT id FROM user WHERE email=?",
      data.email.toLowerCase(),
    ).first())
  )
    await a.api.signUpEmail({
      body: {
        name: data.name || "Owner",
        email: data.email,
        password: data.password,
      },
    });
  const { response: result, headers } = await a.api.signInEmail({
    body: { email: data.email, password: data.password },
    headers: c.req.raw.headers,
    returnHeaders: true,
  });
  const id = result.user.id,
    org = uuid(),
    project = uuid();
  const out = await c.env.DB.batch([
    sql(
      c,
      `UPDATE installation SET owner=?,origin=?,key_check=?,claim_email=NULL,claim_until=NULL WHERE id=1 AND owner IS NULL AND claim_email=? AND claim_until>? AND ${ready}`,
      id,
      new URL(c.req.url).origin,
      await hash("key/" + c.get("instance") + "/" + c.env.APP_MASTER_KEY),
      data.email.toLowerCase(),
      Date.now(),
    ),
    sql(
      c,
      "INSERT INTO orgs SELECT ?,'My organization' WHERE changes()=1",
      org,
    ),
    sql(
      c,
      "INSERT INTO projects SELECT ?,?,'My project' WHERE changes()=1",
      project,
      org,
    ),
    sql(
      c,
      "INSERT INTO members SELECT ?,?,'owner' WHERE changes()=1",
      project,
      id,
    ),
    sql(
      c,
      "INSERT INTO audit(project,actor,action,target,created) SELECT ?,?,'claim',?,? WHERE changes()=1",
      project,
      id,
      org,
      Date.now(),
    ),
  ]);
  if (!out[0].meta.changes) throw new Problem(409, "ALREADY_CLAIMED");
  for (const cookie of headers.getSetCookie())
    c.header("Set-Cookie", cookie, { append: true });
  return c.json({ claimed: true }, 201);
});
api.post("/auth/login", async (c) => {
  const data = login.parse(await body(c));
  const res = await (
    await auth(c)
  ).api.signInEmail({
    body: { email: data.email, password: data.password },
    asResponse: true,
    headers: c.req.raw.headers,
  });
  if (!res.ok) throw new Problem(401, "INVALID_CREDENTIALS");
  for (const cookie of res.headers.getSetCookie())
    c.header("Set-Cookie", cookie, { append: true });
  return c.json({ ok: true });
});
api.post("/auth/logout", async (c) =>
  (await auth(c)).api.signOut({ headers: c.req.raw.headers, asResponse: true }),
);
api.post("/auth/join", async (c) => {
  const data = login.parse(await body(c));
  const d = await hash(data.proof || "");
  const inv = await sql(
    c,
    `UPDATE invites SET pending_email=? WHERE digest=? AND expires>? AND used_by IS NULL AND pending_email IS NULL AND ${ready} RETURNING digest`,
    data.email.toLowerCase(),
    d,
    Date.now(),
  ).first();
  if (!inv) throw new Problem(403, "INVALID_INVITATION");
  await (
    await auth(c)
  ).api.signUpEmail({
    body: {
      email: data.email,
      name: data.name || "Member",
      password: data.password,
    },
  });
  return c.json({ ok: true }, 201);
});
api.post("/auth/recover", async (c) => {
  const { email, password, proof } = login
    .required({ proof: true })
    .parse(await body(c));
  const person = await sql(
    c,
    `DELETE FROM recovery WHERE digest=? AND user=(SELECT id FROM user WHERE email=?) AND ${ready} RETURNING user`,
    await hash(proof),
    email.toLowerCase(),
  ).first<{ user: string }>();
  if (!person) throw new Problem(403, "INVALID_RECOVERY_CODE");
  // Keep the library token server-side. Only a high-entropy, single-use offline code opens this path.
  let token = "";
  const a = await auth(c, (user, value) => {
    if (user === person.user) token = value;
  });
  await a.api.requestPasswordReset({ body: { email } });
  if (!token) throw new Problem(503, "RESET_UNAVAILABLE");
  await a.api.resetPassword({ body: { token, newPassword: password } });
  return c.json({ ok: true });
});
api.use("*", async (c, next) => {
  const session = await (
    await auth(c)
  ).api.getSession({ headers: c.req.raw.headers });
  if (
    !session ||
    Date.now() - session.session.createdAt.getTime() > 30 * 86400000
  )
    throw new Problem(401, "SIGN_IN_REQUIRED");
  c.set("sessionId", session.session.id);
  c.set("user", session.user.id);
  c.set("fresh", Date.now() - session.session.createdAt.getTime() < 600000);
  await next();
});
api.get("/account", async (c) => {
  const row = await sql(
    c,
    "SELECT (SELECT created FROM recovery WHERE user=?) AS created",
    c.get("user"),
  ).first();
  return c.json(row);
});
api.post("/account/recovery", async (c) => {
  fresh(c);
  const proof = randomId() + randomId(),
    user = c.get("user"),
    now = Date.now();
  const [r] = await c.env.DB.batch([
    sql(
      c,
      `INSERT INTO recovery SELECT userId,?,? FROM session WHERE id=? AND userId=? AND ${ready} ON CONFLICT(user) DO UPDATE SET digest=excluded.digest,created=excluded.created`,
      await hash(proof),
      now,
      c.get("sessionId"),
      user,
    ),
    sql(
      c,
      "INSERT INTO audit(actor,action,target,created) SELECT ?,'recovery_created',?,? WHERE changes()=1",
      user,
      user,
      now,
    ),
  ]);
  changed(r);
  return c.json({ proof }, 201);
});
api.post("/account/revoke-others", async (c) => {
  fresh(c);
  const r = await sql(
    c,
    `DELETE FROM session WHERE userId=? AND id!=? AND ${ready}`,
    c.get("user"),
    c.get("sessionId"),
  ).run();
  return c.json({ revoked: r.meta.changes });
});
api.get("/me", async (c) => {
  const user = c.get("user");
  const projects = await sql(
    c,
    "SELECT p.id,p.name,o.name AS organization,o.id AS org,m.role FROM projects p JOIN members m ON p.id=m.project JOIN orgs o ON p.org=o.id WHERE m.user=? ORDER BY p.rowid",
    user,
  ).all();
  const profile = await sql(
    c,
    "SELECT name,email FROM user WHERE id=?",
    user,
  ).first();
  return c.json({
    user,
    ...profile,
    owner: c.get("owner") === user,
    projects: projects.results,
  });
});
api.post("/invitations/accept", async (c) => {
  const { token } = z
    .object({ token: z.string().min(32) })
    .parse(await body(c));
  const digest = await hash(token),
    user = c.get("user");
  const [r] = await c.env.DB.batch([
    sql(
      c,
      `UPDATE invites SET used_by=? WHERE digest=? AND used_by IS NULL AND expires>? AND ${ready} AND EXISTS (SELECT 1 FROM members m WHERE m.project=invites.project AND m.user=invites.issuer AND role='owner') AND NOT EXISTS(SELECT 1 FROM members WHERE project=invites.project AND user=?) AND (pending_email IS NULL OR pending_email=(SELECT email FROM user WHERE id=?))`,
      user,
      digest,
      Date.now(),
      user,
      user,
    ),
    sql(
      c,
      "INSERT INTO members SELECT project,used_by,role FROM invites WHERE digest=? AND changes()=1",
      digest,
    ),
  ]);
  if (!r.meta.changes) throw new Problem(409, "INVITATION_UNAVAILABLE");
  return c.json({ ok: true });
});
