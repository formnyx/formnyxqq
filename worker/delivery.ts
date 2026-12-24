import { z } from "zod";
import { api } from "./identity";
import {
  sql,
  allowed,
  fresh,
  hash,
  changed,
  body,
  Problem,
  uuid,
  type C,
} from "./core";
import { emailConfig, decodeEmail, nativeAllowed } from "./email";
import {
  hook,
  available,
  notify,
  seal,
  unseal,
  type Destination,
} from "./provider";

const base = "/projects/:p/notifications";
const owner = (project: string) => allowed(project, "'owner'");
const scope = (c: C) => [c.req.param("p"), c.get("user")];
function log(c: C, action: string, id: string) {
  return sql(
    c,
    "INSERT INTO audit(project,actor,action,target,created) SELECT ?,?,?,?,? WHERE changes()=1",
    ...scope(c),
    action,
    id,
    Date.now(),
  );
}
api.get(base, async (c) => {
  const [check, targets, history] = await c.env.DB.batch([
    sql(
      c,
      `SELECT id FROM projects WHERE id=? AND ${allowed("projects.id")}`,
      ...scope(c),
    ),
    sql(
      c,
      `SELECT id,channel,state,created,tested,project,secret FROM destinations WHERE project=? AND ${allowed("destinations.project")} AND state!='disabled'`,
      ...scope(c),
    ),
    sql(
      c,
      `SELECT d.id,t.channel,d.state,d.updated,d.attempts,t.state='active' AS active FROM deliveries d JOIN destinations t ON t.id=d.destination WHERE d.project=? AND ${allowed("d.project")} ORDER BY updated DESC LIMIT 25`,
      ...scope(c),
    ),
  ]);
  if (!check.results.length) throw new Problem(404, "NOT_FOUND");
  return c.json({
    available: available(c.env),
    targets: await Promise.all(
      (
        targets.results as (Destination & {
          created: number;
          tested: number;
          state: string;
        })[]
      ).map(async (row) => {
        const { id, channel, state, created, tested } = row;
        const item = { id, channel, state, created, tested };
        if (channel !== "email") return item;
        try {
          const config = decodeEmail(
            c.env,
            await unseal(c.env, c.get("instance"), row),
          );
          const [name, domain] = config.to.split("@");
          return {
            ...item,
            provider: config.provider,
            recipient: name[0] + "•••@" + domain,
          };
        } catch {
          return { ...item, unavailable: true };
        }
      }),
    ),
    history: history.results,
  });
});
api.post(base, async (c) => {
  fresh(c);
  const parsed = z
    .discriminatedUnion("channel", [
      z
        .object({ channel: z.literal("email"), config: emailConfig.optional() })
        .strict(),
      z.object({ channel: z.literal("slack"), url: hook }).strict(),
    ])
    .safeParse(await body(c));
  if (!parsed.success)
    throw new Problem(
      422,
      "INVALID_DESTINATION",
      "Check addresses, provider, region and credential format.",
    );
  const data = parsed.data;
  const channels = available(c.env);
  if (
    !channels[data.channel] ||
    (data.channel === "email" &&
      ((!data.config && !channels.configured) ||
        (data.config?.provider === "native" &&
          !nativeAllowed(c.env, data.config))))
  )
    throw new Problem(
      409,
      "CHANNEL_UNCONFIGURED",
      "Check the Worker email binding or choose a provider with API credentials.",
    );
  const d = { id: uuid(), project: c.req.param("p"), channel: data.channel };
  const secret = await seal(
    c.env.APP_MASTER_KEY,
    c.get("instance"),
    d,
    data.channel === "slack"
      ? data.url
      : JSON.stringify(data.config ?? [c.env.EMAIL_FROM, c.env.EMAIL_TO]),
  );
  const [r] = await c.env.DB.batch([
    sql(
      c,
      `INSERT OR IGNORE INTO destinations(id,project,channel,secret,state,created) SELECT ?,id,?,?,'draft',? FROM projects WHERE id=? AND ${owner("projects.id")}`,
      d.id,
      d.channel,
      secret,
      Date.now(),
      ...scope(c),
    ),
    log(c, "destination_created", d.id),
  ]);
  changed(r);
  return c.json({ id: d.id }, 201);
});
api.post(base + "/:id/test", async (c) => {
  fresh(c);
  const id = z.string().min(1).parse(c.req.param("id"));
  const now = Date.now();
  if (!(await c.env.AUTH_RATE.limit({ key: "test/" + c.get("user") })).success)
    throw new Problem(429, "RATE_LIMITED");
  const target = await sql(
    c,
    `UPDATE destinations SET state='testing',tested=? WHERE id=? AND project=? AND ${owner("destinations.project")} AND state IN ('draft','tested') AND (tested IS NULL OR tested<=?) RETURNING id,project,channel,secret`,
    now,
    id,
    ...scope(c),
    now - 30000,
  ).first<Destination>();
  if (!target)
    throw new Problem(
      409,
      "DESTINATION_UNAVAILABLE",
      "Wait 30 seconds between tests, then refresh and try again.",
    );
  const code =
    target.channel === "email"
      ? crypto.randomUUID().slice(0, 8).toUpperCase()
      : undefined;
  const outcome = await notify(
    c.env,
    c.get("instance"),
    target,
    true,
    uuid(),
    code,
  );
  const proof =
    code && outcome === "accepted" ? await hash(id + "/" + code) : null;
  const [r] = await c.env.DB.batch([
    sql(
      c,
      `UPDATE destinations SET state=?,tested=? WHERE id=? AND project=? AND ${owner("destinations.project")} AND state='testing' AND tested=?`,
      outcome === "accepted" ? "tested" : "draft",
      Date.now(),
      id,
      ...scope(c),
      now,
    ),
    log(c, "test_" + outcome, id),
    ...(proof
      ? [
          sql(
            c,
            "INSERT INTO email_confirmations(destination,digest,expires) SELECT ?,?,? WHERE changes()=1",
            id,
            proof,
            Date.now() + 900000,
          ),
        ]
      : []),
  ]);
  changed(r);
  return c.json({ outcome });
});
api.post(base + "/:id/:action", async (c) => {
  fresh(c);
  const action = z
    .enum(["enable", "disable", "replay"])
    .parse(c.req.param("action"));
  const id = z.string().min(1).parse(c.req.param("id"));
  if (action === "enable") {
    const input = z
      .object({ code: z.string().max(32).optional() })
      .strict()
      .parse(await body(c));
    const digest = await hash(
      id + "/" + (input.code || "").trim().toUpperCase(),
    );
    const [r] = await c.env.DB.batch([
      sql(
        c,
        `UPDATE destinations SET state='active' WHERE id=? AND project=? AND ${owner("destinations.project")} AND state='tested' AND (channel='slack' OR EXISTS(SELECT 1 FROM email_confirmations WHERE destination=destinations.id AND digest=? AND expires>? AND attempts<5))`,
        id,
        ...scope(c),
        digest,
        Date.now(),
      ),
      log(c, "notification_enable", id),
      sql(
        c,
        `UPDATE email_confirmations SET attempts=attempts+1 WHERE destination=? AND attempts<5 AND EXISTS(SELECT 1 FROM destinations WHERE id=email_confirmations.destination AND project=? AND ${owner("destinations.project")} AND state='tested')`,
        id,
        ...scope(c),
      ),
    ]);
    if (!r.meta.changes)
      throw new Problem(
        409,
        "CONFIRMATION_REQUIRED",
        "Check the code or request a new test email.",
      );
    return c.json({ ok: true });
  }
  const q =
    action === "replay"
      ? sql(
          c,
          `UPDATE deliveries SET state='pending',due=?,updated=?,attempts=0 WHERE id=? AND project=? AND ${allowed("deliveries.project")} AND state='failed' AND EXISTS(SELECT 1 FROM destinations WHERE id=deliveries.destination AND state='active') AND EXISTS(SELECT 1 FROM submissions WHERE id=deliveries.submission AND deleted IS NULL AND status!='spam')`,
          Date.now(),
          Date.now(),
          id,
          ...scope(c),
        )
      : sql(
          c,
          `UPDATE destinations SET state='disabled',secret='' WHERE id=? AND project=? AND ${owner("destinations.project")} AND state!='disabled'`,
          id,
          ...scope(c),
        );
  const [r] = await c.env.DB.batch([q, log(c, "notification_" + action, id)]);
  changed(r);
  return c.json({ ok: true });
});

export { deliver, wakeDeliveries } from "./runner";
