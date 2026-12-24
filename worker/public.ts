import { evaluate } from "../shared/rules";
import { Hono } from "hono";
import { normalize, type Config, type Field } from "../shared/form";
import {
  Problem,
  hash,
  parse,
  read,
  sql,
  uuid,
  ready,
  type C,
  type Runtime,
} from "./core";
export const publicApp = new Hono<Runtime>();
const esc = (x: unknown) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
function page(title: string, content: string, theme = "system") {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
 :root{color-scheme:${theme === "system" ? "light dark" : theme};font:16px/1.5 system-ui;color:light-dark(#172135,#e8edfa);background:light-dark(#f5f7fb,#101728)}body{margin:0;padding:clamp(12px,6vw,68px) 12px}main{margin:auto;max-width:500px;background:light-dark(white,#18253b);padding:clamp(20px,5vw,46px);border:1px solid light-dark(#dce3ed,#394960);border-radius:14px;box-shadow:0 6px 24px #10245009}h1{letter-spacing:-.04em;line-height:1.12;margin:0;font-size:1.85rem}label,legend{display:block;font-weight:600;margin:20px 0 7px;font-size:.94rem}input,textarea,select,button{font:inherit;border-radius:7px;padding:11px 12px;border:1px solid light-dark(#b7c4d5,#758398);width:100%;min-width:0;box-sizing:border-box;transition:border-color .18s ease,background .18s ease}input[type=checkbox],input[type=radio]{width:auto;accent-color:#075cc9}fieldset{border:0;padding:0;min-width:0}fieldset label{margin:6px}button{cursor:pointer;background:#075cc9;color:white;font-weight:600;margin-top:24px;border:none}button:hover{background:#054baf}button:disabled{opacity:.65}small{color:inherit;opacity:.85}p{white-space:pre-wrap}h1,p,label{overflow-wrap:anywhere}:focus-visible{outline:3px solid #5293ee;outline-offset:2px}@media(prefers-reduced-motion:reduce){*{transition:none}}@media(max-width:480px){body{padding:0}main{border:0;border-radius:0;box-shadow:none;min-height:100svh;box-sizing:border-box}}</style></head><body><main><h1>${esc(title)}</h1>${content}</main></body></html>`;
}
function control(f: Field) {
  const id = esc(f.key),
    label = esc(f.label) + (f.required ? " *" : ""),
    attrs = `name="${id}" id="field-${id}" ${f.required ? "required" : ""}`;
  if (["radio", "checkbox_group"].includes(f.type))
    return `<fieldset><legend>${label}</legend>${f.options?.map((o) => `<label><input type="${f.type === "radio" ? "radio" : "checkbox"}" name="${id}" value="${esc(o)}" ${f.type === "radio" && f.required ? "required" : ""}> ${esc(o)}</label>`).join("")}</fieldset>`;
  if (["checkbox", "consent"].includes(f.type))
    return `<label><input type="checkbox" ${attrs}> ${label}</label>`;
  return (
    `<label for="field-${id}">${label}</label>` +
    (f.type === "textarea"
      ? `<textarea rows="5" ${attrs}></textarea>`
      : f.type === "select"
        ? `<select ${attrs}><option value="">Select…</option>${f.options?.map((o) => `<option>${esc(o)}</option>`).join("")}</select>`
        : `<input type="${f.type === "phone" ? "tel" : f.type}" ${attrs} ${f.type === "number" ? 'step="any"' : ""}>`)
  );
}
type Form = {
  id: string;
  project: string;
  public: string;
  version: string;
  rev: number;
  status: string;
  config: string;
  instance: string;
};
async function lookup(c: C) {
  const id = c.req.param("id") || "";
  if (!/^[A-Za-z0-9_-]{22}$/.test(id))
    throw new Problem(404, "FORM_UNAVAILABLE");
  const ip = c.req.header("cf-connecting-ip") || "local";
  if (!(await c.env.INGEST_RATE.limit({ key: ip + ":" + id })).success)
    throw new Problem(429, "RATE_LIMITED");
  const form = await sql(
    c,
    "SELECT f.*,v.config,i.instance,i.maintenance,i.origin FROM forms f JOIN versions v ON f.version=v.id JOIN installation i ON i.id=1 WHERE f.public=?",
    id,
  ).first<Form & { maintenance: number; origin: string }>();
  if (!form || form.origin !== new URL(c.req.url).origin)
    throw new Problem(404, "FORM_UNAVAILABLE");
  if (form.maintenance) throw new Problem(503, "TEMPORARILY_UNAVAILABLE");
  return { form, config: JSON.parse(form.config) as Config };
}
publicApp.get("/thanks", (c) =>
  c.html(page("Thank you", "<p>Your response was saved.</p>")),
);
for (const path of ["s", "embed"]) {
  publicApp.get("/" + path + "/:id", async (c) => {
    const { form, config } = await lookup(c),
      embed = path === "embed";
    if (!config.hosted || form.status !== "active" || (embed && !config.embed))
      throw new Problem(404, "FORM_UNAVAILABLE");
    if (embed)
      c.header(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors https:",
      );
    return c.html(
      page(
        config.name,
        `<p>${c.env.STAGING === "true" ? "Test installation · Synthetic data only" : ""}</p><p>${esc(config.description)}</p><form method="post" action="/f/${form.public}">
  <input type="hidden" name="_form_version" value="${form.version}"><input type="hidden" name="_form_nonce" value="${uuid()}">
  ${embed ? '<input type="hidden" name="_form_embed" value="1">' : ""}
  <input hidden name="_form_hp" autocomplete="off" tabindex="-1">
  ${config.fields.map(control).join("")}<button>${esc(config.submit)}</button></form><button id="stop" type="button" hidden>Stop retrying</button><p role="status" id="result" tabindex="-1" data-success="${esc(config.success)}"></p><script src="/submit.js" defer></script><p><small>Powered by Formnyx</small></p>`,
        config.theme,
      ),
    );
  });
}
function cors(c: C, config: Config) {
  const origin = c.req.header("origin");
  if (!config.origins.length) c.header("Access-Control-Allow-Origin", "*");
  else if (origin) {
    if (
      !config.origins.includes(origin) &&
      origin !== new URL(c.req.url).origin
    )
      throw new Problem(403, "ORIGIN_DENIED");
    c.header("Access-Control-Allow-Origin", origin);
    c.header("Vary", "Origin");
  }
}
publicApp.options("/f/:id", async (c) => {
  cors(c, (await lookup(c)).config);
  c.header("Access-Control-Allow-Methods", "POST");
  c.header(
    "Access-Control-Allow-Headers",
    "Accept, Content-Type, Idempotency-Key",
  );
  return c.body(null, 204);
});
async function decode(c: C) {
  const type = c.req.header("content-type") || "";
  const bytes = await read(c.req.raw);
  if (type.split(";")[0] === "application/json") {
    const data = parse(bytes);
    if (!data || typeof data !== "object" || Array.isArray(data))
      throw new Problem(422, "VALIDATION_FAILED");
    return { data: data as Record<string, unknown>, html: false };
  }
  if (
    !["application/x-www-form-urlencoded", "multipart/form-data"].includes(
      type.split(";")[0],
    )
  )
    throw new Problem(415, "UNSUPPORTED_MEDIA_TYPE");
  const data: Record<string, unknown> = Object.create(null);
  let pairs: FormData;
  try {
    if (type.startsWith("application/x-www-form-urlencoded"))
      decodeURIComponent(
        new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      );
    pairs = await new Response(bytes, {
      headers: { "Content-Type": type },
    }).formData();
  } catch {
    throw new Problem(400, "MALFORMED_REQUEST");
  }
  for (const [k, v] of pairs) {
    if (typeof v !== "string") throw new Problem(422, "FILES_DISABLED");
    const old = data[k];
    if (Array.isArray(old)) old.push(v);
    else data[k] = old === undefined ? v : [old, v];
  }
  return { data, html: true };
}
publicApp.post("/f/:id", async (c) => {
  const { form, config } = await lookup(c);
  cors(c, config);
  const { data, html } = await decode(c);
  const meta: Record<string, string> = {};
  for (const k of Object.keys(data)) {
    if (!k.startsWith("_form_") && k !== "cf-turnstile-response") continue;
    if (
      ![
        "_form_hp",
        "_form_nonce",
        "_form_version",
        "_form_embed",
        "cf-turnstile-response",
      ].includes(k) ||
      typeof data[k] !== "string"
    )
      throw new Problem(400, "MALFORMED_REQUEST");
    meta[k] = data[k] as string;
    delete data[k];
  }
  if (meta._form_hp) throw new Problem(403, "SPAM_CHECK_FAILED");
  const embed = meta._form_embed === "1";
  if (embed && (!config.hosted || !config.embed))
    throw new Problem(403, "ORIGIN_DENIED");
  if (embed)
    c.header(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors https:",
    );
  const header = c.req.header("idempotency-key"),
    key = header ?? meta._form_nonce;
  if (
    key !== undefined &&
    (!/^[\w.~-]{16,128}$/.test(key) ||
      (meta._form_nonce !== undefined && meta._form_nonce !== key))
  )
    throw new Problem(400, "INVALID_IDEMPOTENCY_KEY");
  const digest = key ? await hash(key) : null;
  const success = (id: string, replay: boolean) => {
    if (!html || c.req.header("accept")?.includes("application/json"))
      return c.json(
        { id, status: "accepted", requestId: uuid() },
        replay ? 200 : 201,
      );
    return embed
      ? c.html(page(config.success, "", config.theme))
      : c.redirect("/thanks", 303);
  };
  const replay = async () => {
    if (!digest) return;
    const existing = await sql(
      c,
      `SELECT d.*,v.config FROM dedupe d JOIN versions v ON d.version=v.id JOIN forms f ON f.id=d.form WHERE d.form=? AND d.digest=? AND d.expires>? AND f.rev=? AND ${ready}`,
      form.id,
      digest,
      Date.now(),
      form.rev,
    ).first<{
      config: string;
      hash: string;
      removed: number;
      submission: string;
    }>();
    if (!existing) return;
    const match = normalize(JSON.parse(existing.config), data, html);
    if (!match.payload || (await hash(match.payload)) !== existing.hash)
      throw new Problem(409, "IDEMPOTENCY_CONFLICT");
    if (existing.removed) throw new Problem(410, "SUBMISSION_REMOVED");
    return success(existing.submission, true);
  };
  const prev = await replay();
  if (prev) return prev;
  if (form.status !== "active") throw new Problem(404, "FORM_UNAVAILABLE");
  if (meta._form_version !== undefined && meta._form_version !== form.version)
    throw new Problem(409, "FORM_VERSION_CHANGED");
  const { payload, errors } = normalize(config, data, html);
  if (!payload)
    throw new Problem(
      422,
      "VALIDATION_FAILED",
      "Please check the fields.",
      errors,
    );
  const id = uuid(),
    now = Date.now();
  const plan = evaluate(config.rules, JSON.parse(payload));
  const statements = [];
  if (digest)
    statements.push(
      sql(
        c,
        "DELETE FROM dedupe WHERE form=? AND digest=? AND expires<=? AND " +
          ready,
        form.id,
        digest,
        now,
      ),
    );
  statements.push(
    sql(
      c,
      `INSERT INTO submissions(id,project,form,version,test,payload,created,status,tags)
 SELECT ?,project,id,version,0,?,?,?,? FROM forms WHERE id=? AND status='active' AND version=? AND rev=? AND ${ready}
 AND NOT EXISTS(SELECT 1 FROM dedupe WHERE form=? AND digest=?)`,
      id,
      payload,
      now,
      plan.status,
      JSON.stringify(plan.tags),
      form.id,
      form.version,
      form.rev,
      form.id,
      digest,
    ),
  );
  if (digest)
    statements.push(
      sql(
        c,
        "INSERT INTO dedupe(form,digest,hash,submission,version,expires) SELECT ?,?,?,?,?,? WHERE changes()=1",
        form.id,
        digest,
        await hash(payload),
        id,
        form.version,
        now + 604800000,
      ),
    );
  try {
    const results = await c.env.DB.batch(statements);
    if (!results[digest ? 1 : 0].meta.changes) {
      const winner = await replay();
      if (winner) return winner;
      throw new Problem(409, "FORM_VERSION_CHANGED");
    }
  } catch (e) {
    if (e instanceof Problem) throw e;
    const winner = await replay();
    if (winner) return winner;
    if (
      !(await sql(
        c,
        "SELECT id FROM submissions WHERE id=? AND form=? AND deleted IS NULL",
        id,
        form.id,
      ).first())
    )
      throw new Problem(503, "TEMPORARILY_UNAVAILABLE");
  }
  // The outbox is durable before the receipt. A failed wake-up is recovered by cron.
  c.executionCtx.waitUntil(
    sql(
      c,
      "SELECT id FROM deliveries WHERE submission=? AND state='pending' LIMIT 2",
      id,
    )
      .all<{ id: string }>()
      .then(async ({ results }) => {
        if (results.length)
          await c.env.JOBS.sendBatch(
            results.map((row) => ({ body: { v: 1, deliveryId: row.id } })),
          );
      })
      .catch(() => {}),
  );
  if (config.autoAssign)
    c.executionCtx.waitUntil(
      c.env.JOBS.send({ v: 1, eventId: id }).catch(() => {}),
    );
  return success(id, false);
});
publicApp.all("/f/:id", (c) => {
  c.header("Allow", "POST, OPTIONS");
  throw new Problem(405, "METHOD_NOT_ALLOWED");
});
