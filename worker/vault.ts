import { Hono } from "hono";
import { z } from "zod";
import { api } from "./identity";
import {
  hash,
  randomId,
  sql,
  Problem,
  uuid,
  body,
  fresh,
  changed,
  type Runtime,
  type C,
} from "./core";

const base = "/organizations/:org/vault";
const owner =
  "EXISTS (SELECT 1 FROM installation WHERE owner=? AND maintenance=0)";
const scope = (c: C) => [c.req.param("org"), c.get("user")];
function authorize(c: C) {
  if (c.get("owner") !== c.get("user")) throw new Problem(404, "NOT_FOUND");
  if (c.req.method !== "GET") fresh(c);
}
api.get(base, async (c) => {
  authorize(c);
  const [state, devices] = await c.env.DB.batch([
    sql(
      c,
      `SELECT enabled,head,floor FROM vault_state WHERE org=? AND ${owner}`,
      ...scope(c),
    ),
    sql(
      c,
      `SELECT id,label,expires,reported,ack FROM vault_devices WHERE revoked IS NULL AND org=? AND ${owner} ORDER BY created DESC LIMIT 50`,
      ...scope(c),
    ),
  ]);
  if (!state.results.length) throw new Problem(404, "NOT_FOUND");
  return c.json({
    ...(state.results[0] as Record<string, unknown>),
    devices: devices.results,
  });
});
api.patch(base, async (c) => {
  authorize(c);
  const enabled = Number(z.boolean().parse((await body(c)).enabled));
  const [r] = await c.env.DB.batch([
    sql(
      c,
      `UPDATE vault_state SET enabled=?,epoch=?,head=0,floor=0 WHERE enabled!=? AND org=? AND ${owner}`,
      enabled,
      uuid(),
      enabled,
      ...scope(c),
    ),
    sql(
      c,
      "UPDATE vault_devices SET revoked=? WHERE changes()=1 AND revoked IS NULL AND org=?",
      Date.now(),
      c.req.param("org"),
    ),
  ]);
  changed(r);
  return c.json({ enabled });
});
api.post(base + "/devices", async (c) => {
  authorize(c);
  const label = z
    .string()
    .trim()
    .min(1)
    .max(48)
    .parse((await body(c)).label);
  const token = randomId() + randomId(),
    id = uuid(),
    now = Date.now();
  changed(
    await sql(
      c,
      `INSERT INTO vault_devices(id,org,issuer,digest,label,created,expires)
 SELECT ?,org,?,?,?,?,? FROM vault_state WHERE enabled=1 AND org=? AND ${owner}
 AND (SELECT count(*) FROM vault_devices d WHERE d.org=vault_state.org AND revoked IS NULL AND expires>?)<10`,
      id,
      c.get("user"),
      await hash(token),
      label,
      now,
      now + 90 * 86400000,
      ...scope(c),
      now,
    ).run(),
  );
  return c.json({ token, id }, 201);
});
api.delete(base + "/devices/:id", async (c) => {
  authorize(c);
  changed(
    await sql(
      c,
      `UPDATE vault_devices SET revoked=? WHERE id=? AND revoked IS NULL AND org=? AND ${owner}`,
      Date.now(),
      c.req.param("id"),
      ...scope(c),
    ).run(),
  );
  return c.json({ ok: true });
});

export const machine = new Hono<Runtime>();
type State = {
  org: string;
  instance: string;
  epoch: string;
  head: number;
  floor: number;
  enabled: number;
  ack: number | null;
  maintenance: number;
};
const sequence = z
  .string()
  .regex(/^(0|[1-9][0-9]{0,15})$/)
  .transform(Number)
  .pipe(z.number().int().nonnegative().safe());
const guard = `FROM vault_devices d JOIN vault_state v ON d.org=v.org JOIN installation i ON i.owner=d.issuer
WHERE d.digest=? AND d.revoked IS NULL AND d.expires>? AND v.enabled=1 AND i.origin=?`;
async function credential(c: C) {
  if (c.req.header("cookie") || c.req.header("origin"))
    throw new Problem(403, "SCOPE_DENIED");
  const auth = c.req
    .header("authorization")
    ?.match(/^Bearer ([A-Za-z0-9_-]{44})$/);
  if (!auth) throw new Problem(401, "UNAUTHORIZED");
  if (
    !(
      await c.env.INGEST_RATE.limit({
        key: "vault/" + (c.req.header("cf-connecting-ip") || "local"),
      })
    ).success
  )
    throw new Problem(429, "RATE_LIMITED");
  return [await hash(auth[1]), Date.now(), new URL(c.req.url).origin];
}
function check(
  state: State | null,
  epoch?: string,
  after = 0,
  through = after,
) {
  if (!state) throw new Problem(401, "UNAUTHORIZED");
  if (state.maintenance) throw new Problem(503, "MAINTENANCE");
  if (epoch !== undefined) {
    if (epoch !== state.epoch || after > through || through > state.head)
      throw new Problem(409, "vault_reset_required");
    if (after < state.floor) throw new Problem(410, "vault_cursor_expired");
  }
  return state;
}
const stateSql = "SELECT v.*,i.instance,i.maintenance,d.ack " + guard;
machine.get("/state", async (c) => {
  const s = check(
    await sql(c, stateSql, ...(await credential(c))).first<State>(),
  );
  return c.json({
    protocol: 1,
    installationId: s.instance,
    orgId: s.org,
    epoch: s.epoch,
    head: String(s.head),
    floor: String(s.floor),
    scope: "responses",
    serverTime: new Date().toISOString(),
    maxPage: 20,
  });
});
type Row = {
  id: string;
  form: string;
  project: string;
  version: string;
  public: string;
  payload: string;
  created: number;
  deleted: number | null;
  fields: string;
  seq: number;
  op: string;
  submission: string;
};
function projection(row: Row, s: State) {
  const fields = JSON.parse(row.fields) as { label: string; key: string }[];
  return {
    id: row.id,
    orgId: s.org,
    projectId: row.project,
    formId: row.form,
    publicId: row.public,
    versionId: row.version,
    receivedAt: new Date(row.created).toISOString(),
    deletedAt: row.deleted ? new Date(row.deleted).toISOString() : null,
    fields: JSON.parse(row.payload),
    fieldLabels: Object.fromEntries(fields.map((f) => [f.key, f.label])),
  };
}
for (const mode of ["baseline", "changes"]) {
  machine.get("/" + mode, async (c) => {
    const args = await credential(c),
      q = c.req.query(),
      delta = mode === "changes";
    const epoch = z.string().min(1).max(64).parse(q.epoch);
    const after = sequence.parse(delta ? q.after : q.startHead);
    const through = delta ? sequence.parse(q.through) : after;
    const afterId = q.afterId ? z.uuid().parse(q.afterId) : "";
    // 10 records leave room for JSON escaping and labels even at maximum payload size.
    const limit = Math.min(
      10,
      z.coerce
        .number()
        .int()
        .min(1)
        .max(20)
        .parse(q.limit ?? 10),
    );
    const select = `WITH permitted AS (SELECT v.org,v.epoch ${guard} AND i.maintenance=0 AND v.epoch=?)
 SELECT s.id,s.form,s.project,s.version,s.payload,s.created,s.deleted,f.public,json_extract(ver.config,'$.fields') fields`;
    const dataset = delta
      ? `${select},j.seq,j.submission,j.op FROM permitted p JOIN vault_changes j ON j.org=p.org AND j.epoch=p.epoch
 LEFT JOIN submissions s ON s.id=j.submission AND s.test=0 AND s.project IN(SELECT id FROM projects WHERE org=p.org)
 LEFT JOIN forms f ON f.id=s.form LEFT JOIN versions ver ON ver.id=s.version
 WHERE j.seq>? AND j.seq<=? ORDER BY j.seq LIMIT ?`
      : `${select} FROM permitted p JOIN projects pr ON pr.org=p.org JOIN submissions s ON s.project=pr.id
 JOIN forms f ON f.id=s.form JOIN versions ver ON ver.id=s.version WHERE s.test=0 AND s.id>? ORDER BY s.id LIMIT ?`;
    const [metadata, page] = await c.env.DB.batch([
      sql(c, stateSql, ...args),
      sql(
        c,
        dataset,
        ...args,
        epoch,
        ...(delta ? [after, through, limit] : [afterId, limit]),
      ),
    ]);
    const s = check(
      (metadata.results[0] as State | undefined) ?? null,
      epoch,
      after,
      through,
    );
    const rows = page.results as Row[];
    if (!delta)
      return c.json({
        epoch,
        startHead: String(after),
        items: rows.map((r) => projection(r, s)),
        nextAfterId: rows.at(-1)?.id ?? afterId,
        done: rows.length < limit,
      });
    if (
      rows.length !== Math.min(through - after, limit) ||
      rows.some((r, i) => r.seq !== after + i + 1 || (r.op === "purge" && r.id))
    )
      throw new Problem(503, "VAULT_GAP");
    const next = after + rows.length;
    return c.json({
      epoch,
      from: String(after),
      through: String(through),
      items: rows.map((r) =>
        r.id
          ? { seq: String(r.seq), op: "upsert", response: projection(r, s) }
          : { seq: String(r.seq), op: "purge", id: r.submission },
      ),
      next: String(next),
      done: next === through,
    });
  });
}
machine.post("/ack", async (c) => {
  const args = await credential(c);
  const { epoch, seq } = z
    .object({
      epoch: z.string(),
      seq: sequence,
      baselineComplete: z.literal(true),
    })
    .strict()
    .parse(await body(c));
  const now = Date.now();
  const [state, result] = await c.env.DB.batch([
    sql(c, stateSql, ...args),
    sql(
      c,
      `UPDATE vault_devices SET reported=?,ack=? WHERE id IN (SELECT d.id ${guard} AND i.maintenance=0 AND v.epoch=? AND ? BETWEEN v.floor AND v.head AND coalesce(d.ack,0)<=?)`,
      now,
      seq,
      ...args,
      epoch,
      seq,
      seq,
    ),
  ]);
  const s = check((state.results[0] as State | undefined) ?? null, epoch, seq);
  if (!result.meta.changes) throw new Problem(409, "vault_reset_required");
  return c.json({
    reportedAt: new Date(now).toISOString(),
    seq: String(seq),
    head: String(s.head),
  });
});
