import { tags } from "../shared/rules";
import { z } from "zod";
import { api } from "./identity";
import {
  sql,
  allowed,
  all,
  staff,
  body,
  changed,
  revision,
  fresh,
  Problem,
  uuid,
  randomId,
  hash,
  ready,
  type C,
} from "./core";
import { schema, normalize, type Config } from "../shared/form";

const name = z.string().trim().min(1).max(80);
const roles = "'owner'";
const who = (c: C) => c.get("user");
const items = async (c: C, q: string, ...args: unknown[]) =>
  c.json({ items: (await sql(c, q, ...args).all()).results });
const manager = (column: string) => allowed(column);
async function workspace(c: C, newOrg: boolean) {
  if (c.get("owner") !== who(c)) throw new Problem(403, "FORBIDDEN");
  const label = name.parse((await body(c)).name);
  const org = newOrg ? uuid() : c.req.param("org"),
    id = uuid(),
    user = who(c);
  const statements = newOrg
    ? [
        sql(
          c,
          `INSERT INTO orgs SELECT ?,? WHERE ${ready} AND (SELECT owner FROM installation)=?`,
          org,
          label,
          user,
        ),
      ]
    : [];
  const r = await c.env.DB.batch([
    ...statements,
    sql(
      c,
      `INSERT INTO projects SELECT ?,id,? FROM orgs WHERE id=? AND ${ready} AND (SELECT owner FROM installation)=?`,
      id,
      newOrg ? "Main project" : label,
      org,
      user,
    ),
    sql(
      c,
      "INSERT INTO members SELECT ?,?,'owner' WHERE changes()=1",
      id,
      user,
    ),
  ]);
  changed(r[r.length - 1]);
  return c.json({ id, org }, 201);
}
api.post("/organizations", (c) => workspace(c, true));
api.post("/organizations/:org/projects", (c) => workspace(c, false));
api.get("/projects/:p/members", (c) =>
  items(
    c,
    `SELECT u.id,u.name,mbr.role FROM members mbr JOIN user u ON u.id=mbr.user WHERE mbr.project=? AND ${allowed("mbr.project", staff)}`,
    c.req.param("p"),
    who(c),
  ),
);
api.post("/projects/:p/members", async (c) => {
  fresh(c);
  const role = z
    .enum(["operator", "manager", "viewer"])
    .parse((await body(c)).role);
  const token = randomId() + randomId();
  changed(
    await sql(
      c,
      `INSERT INTO invites(digest,project,role,issuer,expires,used_by) SELECT ?,id,?,?,?,NULL FROM projects WHERE id=? AND ${allowed("projects.id", roles)}`,
      await hash(token),
      role,
      who(c),
      Date.now() + 86400000,
      c.req.param("p"),
      who(c),
    ).run(),
  );
  return c.json({ link: new URL("/invite#" + token, c.req.url).href }, 201);
});
api.get("/projects/:p/invitations", (c) =>
  items(
    c,
    `SELECT substr(digest,1,24) AS id,role,expires FROM invites WHERE project=? AND ${allowed("invites.project", roles)} AND used_by IS NULL AND expires>? ORDER BY expires DESC LIMIT 50`,
    c.req.param("p"),
    who(c),
    Date.now(),
  ),
);
api.delete("/projects/:p/invitations/:id", async (c) => {
  fresh(c);
  const id = z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .parse(c.req.param("id"));
  const [r] = await c.env.DB.batch([
    sql(
      c,
      `DELETE FROM invites WHERE project=? AND ${allowed("invites.project", roles)} AND substr(digest,1,24)=? AND used_by IS NULL`,
      c.req.param("p"),
      who(c),
      id,
    ),
    sql(
      c,
      "INSERT INTO audit(project,actor,action,target,created) SELECT ?,?,'invitation_revoked',?,? WHERE changes()=1",
      c.req.param("p"),
      who(c),
      id,
      Date.now(),
    ),
  ]);
  changed(r);
  return c.json({ ok: true });
});
api.get("/projects/:p/audit", (c) =>
  items(
    c,
    `SELECT a.id,a.action,a.created,u.name FROM audit a LEFT JOIN user u ON a.actor=u.id WHERE a.project=? AND ${allowed("a.project", roles)} ORDER BY a.created DESC LIMIT 30`,
    c.req.param("p"),
    who(c),
  ),
);
api.delete("/projects/:p/members/:id", async (c) => {
  fresh(c);
  changed(
    await sql(
      c,
      `DELETE FROM members WHERE project=? AND user=? AND role!='owner' AND ${allowed("members.project", roles)}`,
      c.req.param("p"),
      c.req.param("id"),
      who(c),
    ).run(),
  );
  return c.json({ ok: true });
});
api.get("/projects/:p/forms", (c) =>
  items(
    c,
    `SELECT id,name,status,public,rev,version,created FROM forms WHERE project=? AND ${allowed("forms.project", all)} ORDER BY created DESC LIMIT 50`,
    c.req.param("p"),
    who(c),
  ),
);
api.post("/projects/:p/forms", async (c) => {
  const config = schema.parse(await body(c)),
    id = uuid();
  changed(
    await sql(
      c,
      `INSERT INTO forms(id,project,public,name,draft,created) SELECT ?,id,?,?,?,? FROM projects WHERE id=? AND ${manager("projects.id")}`,
      id,
      randomId(),
      config.name,
      JSON.stringify(config),
      Date.now(),
      c.req.param("p"),
      who(c),
    ).run(),
  );
  return c.json({ id }, 201);
});
api.get("/forms/:id", async (c) => {
  const row = await sql(
    c,
    `SELECT f.*,v.config FROM forms f LEFT JOIN versions v ON f.version=v.id WHERE f.id=? AND ${manager("f.project")}`,
    c.req.param("id"),
    who(c),
  ).first<{ rev: number; draft: string; config: string | null }>();
  if (!row) throw new Problem(404, "NOT_FOUND");
  c.header("ETag", '"' + row.rev + '"');
  return c.json({
    ...row,
    draft: JSON.parse(row.draft),
    live: row.config ? JSON.parse(row.config) : null,
  });
});
api.patch("/forms/:id", async (c) => {
  const v = schema.parse(await body(c)),
    rev = revision(c);
  changed(
    await sql(
      c,
      `UPDATE forms SET name=?,draft=?,rev=rev+1 WHERE id=? AND rev=? AND ${manager("forms.project")}`,
      v.name,
      JSON.stringify(v),
      c.req.param("id"),
      rev,
      who(c),
    ).run(),
  );
  return c.json({ rev: rev + 1 });
});
api.get("/forms/:id/versions", (c) =>
  items(
    c,
    `SELECT v.* FROM versions v JOIN forms f ON v.form=f.id WHERE f.id=? AND ${manager("f.project")} ORDER BY v.created DESC LIMIT 50`,
    c.req.param("id"),
    who(c),
  ),
);
api.post("/forms/:id/publish", async (c) => {
  const id = c.req.param("id"),
    version = uuid(),
    rev = revision(c);
  const [r] = await c.env.DB.batch([
    sql(
      c,
      `INSERT INTO versions SELECT ?,id,draft,? FROM forms WHERE id=? AND rev=? AND status!='archived' AND ${manager("forms.project")}
  AND (json_extract(draft,'$.hosted')=0 OR json_array_length(draft,'$.fields')>0)
  AND (json_extract(draft,'$.autoAssign') IS NULL OR EXISTS(SELECT 1 FROM members a WHERE a.project=forms.project AND a.user=json_extract(draft,'$.autoAssign') AND a.role!='viewer'))`,
      version,
      Date.now(),
      id,
      rev,
      who(c),
    ),
    sql(
      c,
      "UPDATE forms SET version=?,status=CASE WHEN status='paused' THEN 'paused' ELSE 'active' END,rev=rev+1 WHERE id=? AND changes()=1",
      version,
      id,
    ),
  ]);
  changed(r);
  return c.json({ version, rev: rev + 1 });
});
api.post("/forms/:id/test-submissions", async (c) => {
  const r = await sql(
    c,
    `SELECT v.config,f.version FROM forms f JOIN versions v ON v.id=f.version WHERE f.id=? AND ${allowed("f.project", staff)}`,
    c.req.param("id"),
    who(c),
  ).first<{ config: string; version: string }>();
  if (!r) throw new Problem(404, "NOT_FOUND");
  const { payload, errors } = normalize(
    JSON.parse(r.config) as Config,
    await body(c),
    true,
  );
  if (!payload)
    throw new Problem(422, "VALIDATION_FAILED", "Check the fields", errors);
  const id = uuid();
  changed(
    await sql(
      c,
      `INSERT INTO submissions(id,project,form,version,test,payload,created) SELECT ?,project,id,version,1,?,? FROM forms WHERE id=? AND version=? AND ${allowed("forms.project", staff)}`,
      id,
      payload,
      Date.now(),
      c.req.param("id"),
      r.version,
      who(c),
    ).run(),
  );
  return c.json({ id }, 201);
});
api.post("/forms/:id/:action", async (c) => {
  const action = c.req.param("action"),
    rev = revision(c);
  const transitions: Record<string, string[]> = {
    pause: ["active", "paused"],
    resume: ["paused", "active"],
    archive: ["active", "archived"],
    unarchive: ["archived", "paused"],
  };
  if (!Object.hasOwn(transitions, action)) throw new Problem(404, "NOT_FOUND");
  const [from, to] = transitions[action];
  changed(
    await sql(
      c,
      `UPDATE forms SET status=?,rev=rev+1 WHERE id=? AND status=? AND rev=? AND ${manager("forms.project")}`,
      to,
      c.req.param("id"),
      from,
      rev,
      who(c),
    ).run(),
  );
  return c.json({ rev: rev + 1 });
});
const status = z.enum(["new", "in_progress", "resolved", "archived", "spam"]);
const csv = (v: unknown) => {
  let str = String(v ?? "");
  if (/^(?:\s*[=+@-]|[\t\n\r])/.test(str)) str = "'" + str;
  return '"' + str.replaceAll('"', '""') + '"';
};
async function inbox(c: C, download = false) {
  const q = c.req.query(),
    project = c.req.param("p"),
    trash = q.view === "trash";
  if (download) fresh(c);
  const scope = download
    ? "'owner','manager'"
    : trash
      ? "'owner','manager'"
      : q.view === "test"
        ? staff
        : all;
  const clauses = [
    "s.project=?",
    allowed("s.project", scope),
    "s.test=?",
    trash ? "s.deleted IS NOT NULL AND s.purge_after>?" : "s.deleted IS NULL",
  ];
  const values: unknown[] = [project, who(c), Number(q.view === "test")];
  if (trash) values.push(Date.now());
  if (q.status) {
    clauses.push("s.status=?");
    values.push(status.parse(q.status));
  }
  if (q.tag) {
    clauses.push(allowed("s.project", staff));
    values.push(who(c));
    clauses.push("EXISTS(SELECT 1 FROM json_each(s.tags) WHERE value=?)");
    values.push(q.tag);
  }
  if (q.form) {
    clauses.push("s.form=?");
    values.push(q.form);
  }
  if (q.view === "unread") clauses.push("s.unread=1");
  if (q.q) {
    clauses.push("s.created>=? AND instr(lower(s.payload),lower(?))>0");
    values.push(Date.now() - 30 * 86400000, z.string().max(80).parse(q.q));
  }
  if (q.cursor) {
    const [stamp, id] = q.cursor.split(".");
    clauses.push("(s.created,s.id)<(?,?)");
    values.push(
      z.coerce.number().int().positive().parse(stamp),
      z.uuid().parse(id),
    );
  }
  const { results } = await sql(
    c,
    `SELECT s.id,s.form,f.name,s.created,s.payload,s.status,s.unread,s.rev,s.version,s.deleted,s.test,
 CASE WHEN ${allowed("s.project", staff)} THEN s.tags ELSE '[]' END tags,
 CASE WHEN ${allowed("s.project", staff)} THEN s.assignee END assignee
 FROM submissions s JOIN forms f ON s.form=f.id WHERE ${clauses.join(" AND ")} ORDER BY s.created DESC,s.id DESC LIMIT 11`,
    who(c),
    who(c),
    ...values,
  ).all<{ id: string; created: number; payload: string; tags: string }>();
  const rows = results.slice(0, 10).map((r) => ({
    ...r,
    tags: JSON.parse(r.tags),
    payload: JSON.parse(r.payload),
  }));
  const nextCursor =
    results.length > 10 ? rows[9].created + "." + rows[9].id : null;
  if (!download) return c.json({ items: rows, nextCursor });
  if (
    !(await sql(
      c,
      `SELECT id FROM projects WHERE id=? AND ${manager("projects.id")}`,
      project,
      who(c),
    ).first())
  )
    throw new Problem(404, "NOT_FOUND");
  c.header("X-Next-Cursor", nextCursor || "");
  if (q.format === "csv") {
    c.header("Content-Type", "text/csv; charset=utf-8");
    c.header("Content-Disposition", 'attachment; filename="formnyx.csv"');
    const keys = Array.from(
      new Set(rows.flatMap((r) => Object.keys(r.payload))),
    );
    const data = rows.map((r) => [
      r.id,
      new Date(r.created).toISOString(),
      ...keys.map((k) =>
        typeof r.payload[k] === "object"
          ? JSON.stringify(r.payload[k])
          : r.payload[k],
      ),
    ]);
    return c.body(
      [["id", "received", ...keys], ...data]
        .map((row) => row.map(csv).join(","))
        .join("\r\n"),
    );
  }
  return c.json({
    schema: 1,
    project,
    exportedAt: new Date().toISOString(),
    snapshot: false,
    items: rows,
    nextCursor,
  });
}
api.get("/projects/:p/submissions", (c) => inbox(c));
api.post("/projects/:p/bulk", async (c) => {
  const data = z
    .object({
      items: z
        .array(z.object({ id: z.uuid(), rev: z.number().int().positive() }))
        .min(1)
        .max(10),
      status,
    })
    .strict()
    .parse(await body(c));
  const ids = JSON.stringify(data.items);
  // One D1 statement. A stale row or mismatched scope prevents the whole update.
  const r = await sql(
    c,
    `WITH requested AS (SELECT json_extract(value,'$.id') id,json_extract(value,'$.rev') rev FROM json_each(?)),
 eligible AS MATERIALIZED (SELECT s.id FROM submissions s WHERE s.project=? AND s.deleted IS NULL AND s.test=0 AND (s.id,s.rev) IN (SELECT id,rev FROM requested) AND ${allowed("s.project", staff)})
 UPDATE submissions SET status=?,rev=rev+1 WHERE id IN(SELECT id FROM eligible) AND (SELECT count(*) FROM eligible)=?`,
    ids,
    c.req.param("p"),
    who(c),
    data.status,
    data.items.length,
  ).run();
  changed(r);
  return c.json({ updated: r.meta.changes });
});
api.get("/projects/:p/export", (c) => inbox(c, true));
api.get("/submissions/:id/notes", (c) =>
  items(
    c,
    `SELECT n.id,n.body,n.created,u.name FROM notes n JOIN user u ON u.id=n.user JOIN submissions s ON s.id=n.submission WHERE s.id=? AND s.deleted IS NULL AND ${allowed("s.project", staff)} ORDER BY n.created DESC LIMIT 50`,
    c.req.param("id"),
    who(c),
  ),
);
api.post("/submissions/:id/notes", async (c) => {
  const note = z
    .string()
    .trim()
    .min(1)
    .max(4000)
    .parse((await body(c)).body);
  changed(
    await sql(
      c,
      `INSERT INTO notes SELECT ?,id,?,?,? FROM submissions WHERE id=? AND deleted IS NULL AND ${allowed("submissions.project", staff)}`,
      uuid(),
      who(c),
      note,
      Date.now(),
      c.req.param("id"),
      who(c),
    ).run(),
  );
  return c.json({ ok: true }, 201);
});
api.patch("/submissions/:id", async (c) => {
  const patch = z
    .object({
      status: status.optional(),
      unread: z.boolean().optional(),
      assigneeId: z.string().nullable().optional(),
      tags: tags.optional(),
    })
    .strict()
    .parse(await body(c));
  changed(
    await sql(
      c,
      `UPDATE submissions SET tags=coalesce(?,tags),status=coalesce(?,status),unread=coalesce(?,unread),assignee=CASE WHEN ? THEN ? ELSE assignee END,rev=rev+1 WHERE id=? AND rev=? AND deleted IS NULL AND ${allowed("submissions.project", staff)} AND (? IS NULL OR EXISTS(SELECT 1 FROM members m WHERE m.user=? AND m.project=submissions.project AND m.role!='viewer'))`,
      patch.tags ? JSON.stringify(patch.tags) : null,
      patch.status ?? null,
      patch.unread === undefined ? null : Number(patch.unread),
      Number("assigneeId" in patch),
      patch.assigneeId ?? null,
      c.req.param("id"),
      revision(c),
      who(c),
      patch.assigneeId ?? null,
      patch.assigneeId ?? null,
    ).run(),
  );
  return c.json({ ok: true });
});
api.delete("/submissions/:id", async (c) => {
  const now = Date.now();
  changed(
    await sql(
      c,
      `UPDATE submissions SET deleted=?,purge_after=?,rev=rev+1 WHERE id=? AND rev=? AND deleted IS NULL AND ${allowed("submissions.project", staff)}`,
      now,
      now + 30 * 86400000,
      c.req.param("id"),
      revision(c),
      who(c),
    ).run(),
  );
  return c.json({ ok: true });
});
api.post("/trash/submission/:id/restore", async (c) => {
  changed(
    await sql(
      c,
      `UPDATE submissions SET deleted=NULL,purge_after=NULL,rev=rev+1 WHERE id=? AND rev=? AND purge_after>? AND ${manager("submissions.project")}`,
      c.req.param("id"),
      revision(c),
      Date.now(),
      who(c),
    ).run(),
  );
  return c.json({ ok: true });
});
api.get("/projects/:p/analytics", (c) =>
  items(
    c,
    `SELECT status,count(*) AS total FROM submissions s WHERE s.project=? AND ${allowed("s.project", all)} AND s.test=0 AND s.deleted IS NULL AND s.created>=? GROUP BY status`,
    c.req.param("p"),
    who(c),
    Date.now() - 30 * 86400000,
  ),
);
api.get("/settings/health", async (c) => {
  if (c.get("owner") !== who(c)) throw new Problem(403, "FORBIDDEN");
  return c.json(
    await sql(
      c,
      "SELECT last_cron,probe_received,(SELECT count(*) FROM events WHERE state='pending') AS pending,(SELECT count(*) FROM deliveries WHERE state='unknown') AS ambiguous,(SELECT count(*) FROM deliveries WHERE state='failed') AS failed,(SELECT count(*) FROM submissions WHERE purge_after>unixepoch()*1000) AS trash,(SELECT count(*) FROM submissions WHERE purge_after<=unixepoch()*1000) AS expired,(SELECT created FROM audit WHERE action='kit_end' ORDER BY id DESC LIMIT 1) AS last_kit FROM installation",
    ).first(),
  );
});
export { api };
