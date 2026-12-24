import { notify, type Destination } from "./provider.ts";
const ready = "(SELECT maintenance FROM installation WHERE id=1)=0";
const uuid = () => crypto.randomUUID();
// The sending transition is the last cancellable point. Expiry becomes unknown, never a blind retry.
export async function deliver(env: Env, id: string) {
  const now = Date.now(),
    fence = uuid();
  const claim = await env.DB.prepare(
    `UPDATE deliveries SET state='sending',lease=?,fence=?,updated=?,attempts=attempts+1
 WHERE id=? AND state='pending' AND due<=? AND ${ready}
 AND EXISTS(SELECT 1 FROM submissions WHERE id=deliveries.submission AND deleted IS NULL AND test=0 AND status!='spam')
 AND EXISTS(SELECT 1 FROM destinations WHERE id=deliveries.destination AND state='active') RETURNING destination,attempts`,
  )
    .bind(now + 60000, fence, now, id, now)
    .first<{ destination: string; attempts: number }>();
  if (!claim) return;
  const target = await env.DB.prepare(
    `SELECT t.id,t.project,t.channel,t.secret,i.instance FROM destinations t JOIN installation i ON i.id=1 AND i.maintenance=0 JOIN deliveries d ON d.destination=t.id JOIN submissions s ON s.id=d.submission WHERE t.id=? AND t.state='active' AND d.id=? AND d.fence=? AND d.state='sending' AND d.lease>? AND s.deleted IS NULL AND s.status!='spam'`,
  )
    .bind(claim.destination, id, fence, Date.now() + 8000)
    .first<Destination & { instance: string }>();
  const outcome = target
    ? await notify(env, target.instance, target, false, id)
    : "cancelled";
  const retry = outcome === "limited" && claim.attempts < 5;
  const state = retry ? "pending" : outcome === "limited" ? "failed" : outcome;
  const delay = retry
    ? ([60, 300, 1800, 7200][claim.attempts - 1] + Math.random() * 10) * 1000
    : 0;
  const end = Date.now();
  await env.DB.prepare(
    `UPDATE deliveries SET state=CASE WHEN ?='pending' AND (NOT EXISTS(SELECT 1 FROM destinations WHERE id=deliveries.destination AND state='active') OR NOT EXISTS(SELECT 1 FROM submissions WHERE id=deliveries.submission AND deleted IS NULL AND status!='spam')) THEN 'cancelled' ELSE ? END,
 due=?,updated=?,lease=NULL,fence=NULL WHERE id=? AND state='sending' AND fence=? AND lease>?`,
  )
    .bind(state, state, Math.ceil(end + delay), end, id, fence, end)
    .run();
}
export async function wakeDeliveries(env: Env, now: number) {
  const [, due] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE deliveries SET state='unknown',updated=?,fence=NULL,lease=NULL WHERE id IN(SELECT id FROM deliveries WHERE state='sending' AND lease<=? ORDER BY lease LIMIT 10) AND ${ready}`,
    ).bind(now, now),
    env.DB.prepare(
      `SELECT id FROM deliveries WHERE state='pending' AND due<=? AND ${ready} ORDER BY due LIMIT 10`,
    ).bind(now),
  ]);
  if (due.results.length)
    await env.JOBS.sendBatch(
      due.results.map((row) => ({
        body: { v: 1, deliveryId: (row as { id: string }).id },
      })),
    );
}
