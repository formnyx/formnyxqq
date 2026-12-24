import { Hono } from "hono";
import { z } from "zod";
import { api } from "./identity";
import {
  fresh,
  sql,
  uuid,
  hash,
  randomId,
  body,
  Problem,
  type C,
  type Runtime,
} from "./core";

// Only these projected columns may leave D1. No authentication tables, keys or webhooks.
const columns = {
  orgs: "id,name",
  projects: "id,org,name",
  forms: "id,project,public,name,draft,rev,status,version,created",
  versions: "id,form,config,created",
  submissions:
    "id,project,form,version,test,payload,created,status,unread,assignee,rev,deleted,purge_after,tags",
  notes: "id,submission,user,body,created",
  user: "id,name,email",
  members: "project,user,role",
  destinations: "id,project,channel,state,created,tested",
  deliveries: "id,project,destination,submission,state,attempts,updated",
  audit: "id,project,actor,action,target,created",
};
type Table = keyof typeof columns;
const tables = Object.keys(columns) as Table[];
const duration = 1800000;
api.post("/settings/kit/start", async (c) => {
  fresh(c);
  if (c.get("owner") !== c.get("user")) throw new Problem(403, "FORBIDDEN");
  z.object({ confirm: z.literal("Pause intake for backup") })
    .strict()
    .parse(await body(c));

  const token = randomId() + randomId(),
    id = uuid(),
    started = Date.now(),
    expires = started + duration;
  const user = c.get("user");
  // D1 batches commit or roll back together. Refuse to start while a provider is in flight.
  const [gate, , freeze] = await c.env.DB.batch([
    sql(
      c,
      `UPDATE installation SET maintenance=1 WHERE id=1 AND maintenance=0 AND owner=?
  AND EXISTS(SELECT 1 FROM session WHERE id=? AND userId=?)
  AND NOT EXISTS(SELECT 1 FROM deliveries WHERE state='sending')
  AND NOT EXISTS(SELECT 1 FROM destinations WHERE state='testing')
  AND NOT EXISTS(SELECT 1 FROM submissions WHERE purge_after<=?)
  AND NOT EXISTS(SELECT 1 FROM kit_freeze)`,
      user,
      c.get("sessionId"),
      user,
      expires,
    ),
    sql(
      c,
      "INSERT INTO audit(actor,action,target,created) SELECT ?,'kit_start',?,? WHERE changes()=1",
      user,
      id,
      started,
    ),
    sql(
      c,
      "INSERT INTO kit_freeze SELECT ?,?,?,?,? WHERE changes()=1",
      id,
      await hash(token),
      started,
      expires,
      user,
    ),
  ]);
  if (!gate.meta.changes || !freeze.meta.changes)
    throw new Problem(
      409,
      "BACKUP_BUSY",
      "Wait for sends or scheduled deletion to finish before trying again.",
    );
  return c.json(
    {
      token,
      exportId: id,
      installationId: c.get("instance"),
      started,
      expires,
    },
    201,
  );
});
export const kit = new Hono<Runtime>();
const gate =
  "FROM kit_freeze k JOIN installation i ON i.id=1 AND i.owner=k.owner AND i.maintenance=1 WHERE k.digest=? AND k.expires>? AND i.origin=?";
async function args(c: C) {
  if (c.req.header("cookie") || c.req.header("origin"))
    throw new Problem(403, "SCOPE_DENIED");
  const token = c.req
    .header("authorization")
    ?.match(/^Bearer ([A-Za-z0-9_-]{44})$/)?.[1];
  if (!token) throw new Problem(401, "UNAUTHORIZED");
  return [await hash(token), Date.now(), new URL(c.req.url).origin];
}
kit.get("/manifest", async (c) => {
  const proof = await args(c);
  const row = await sql(
    c,
    `SELECT k.id,k.started,k.expires,i.instance,${tables.map((t) => `(SELECT count(*) FROM "${t}") AS "${t}"`).join(",")} ${gate}`,
    ...proof,
  ).first();
  if (!row) throw new Problem(401, "EXPIRED_EXPORT");
  return c.json({
    schemaVersion: 10,
    applicationVersion: "0.1.0",
    exportId: row.id,
    installationId: row.instance,
    started: row.started,
    expires: row.expires,
    counts: Object.fromEntries(tables.map((t) => [t, row[t]])),
  });
});
kit.get("/page/:table", async (c) => {
  const t = c.req.param("table") as Table;
  if (!Object.hasOwn(columns, t)) throw new Problem(404, "NOT_FOUND");
  const after = z.coerce
    .number()
    .int()
    .nonnegative()
    .safe()
    .parse(c.req.query("after") ?? 0);
  const proof = await args(c);
  const [permit, page] = await c.env.DB.batch([
    sql(c, "SELECT k.id " + gate, ...proof),
    sql(
      c,
      `SELECT rowid AS cursor,${columns[t]} FROM "${t}" WHERE rowid>? AND EXISTS(SELECT 1 ${gate}) ORDER BY rowid LIMIT 5`,
      after,
      ...proof,
    ),
  ]);
  if (!permit.results.length) throw new Problem(401, "EXPIRED_EXPORT");
  return c.json({
    exportId: (permit.results[0] as { id: string }).id,
    items: page.results,
  });
});
export async function finishKit(env: Env, digest?: string, origin?: string) {
  const now = Date.now();
  const [r] = await env.DB.batch([
    env.DB.prepare(
      "DELETE FROM kit_freeze WHERE " +
        (digest
          ? "digest=? AND (SELECT origin FROM installation)=? AND expires>?"
          : "expires<=?"),
    ).bind(...(digest ? [digest, origin, now] : [now])),
    env.DB.prepare(
      "UPDATE installation SET maintenance=0 WHERE id=1 AND changes()=1 AND maintenance=1",
    ),
    env.DB.prepare(
      "INSERT INTO audit(actor,action,target,created) SELECT owner,?,instance,? FROM installation WHERE changes()=1",
    ).bind(digest ? "kit_end" : "kit_expired", now),
  ]);
  return r.meta.changes;
}
kit.post("/end", async (c) => {
  const [digest, , origin] = await args(c);
  if (!(await finishKit(c.env, String(digest), String(origin))))
    throw new Problem(401, "EXPIRED_EXPORT");
  return c.json({ ok: true });
});
