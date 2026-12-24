import type { Context } from "hono";
import { utf8 } from "../shared/form";
export type Runtime = {
  Bindings: Env;
  Variables: {
    user: string;
    sessionId: string;
    fresh: boolean;
    instance: string;
    owner: string | null;
  };
};
export type C = Context<Runtime>;
export const uuid = () => crypto.randomUUID();
export const randomId = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .slice(0, 22);
export const hash = async (s: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", utf8.encode(s))),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
export const sql = (c: C, q: string, ...values: unknown[]) =>
  c.env.DB.prepare(q).bind(...values);
export class Problem extends Error {
  constructor(
    public status: number,
    public code: string,
    message = code.replaceAll("_", " ").toLowerCase(),
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}
export async function read(req: Request, limit = 65536) {
  if (Number(req.headers.get("content-length")) > limit)
    throw new Problem(413, "BODY_TOO_LARGE");
  const stream = req.body?.getReader();
  const bytes = new Uint8Array(limit);
  let n = 0;
  if (stream)
    while (true) {
      const { done, value } = await stream.read();
      if (done) break;
      if (n + value.length > limit) {
        await stream.cancel();
        throw new Problem(413, "BODY_TOO_LARGE");
      }
      bytes.set(value, n);
      n += value.length;
    }
  return bytes.slice(0, n);
}
export function parse(b: Uint8Array) {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(b));
  } catch {
    throw new Problem(400, "MALFORMED_REQUEST");
  }
}
export async function body(c: C) {
  if (c.req.header("content-type")?.split(";")[0] !== "application/json")
    throw new Problem(415, "UNSUPPORTED_MEDIA_TYPE");
  const v = parse(await read(c.req.raw));
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw new Problem(422, "VALIDATION_FAILED");
  return v;
}
export function revision(c: C) {
  const r = c.req.header("If-Match");
  if (!r || !/^"\d+"$/.test(r)) throw new Problem(428, "REVISION_REQUIRED");
  return Number(r.slice(1, -1));
}
export function changed(r: D1Result) {
  if (!r.meta.changes)
    throw new Problem(
      409,
      "CONFLICT",
      "Record changed or no longer available. Refresh before retrying.",
    );
}
export function fresh(c: C) {
  if (!c.get("fresh"))
    throw new Problem(
      403,
      "SIGN_IN_AGAIN",
      "Sign out and sign back in to confirm this action.",
    );
}
export const ready = "(SELECT maintenance FROM installation WHERE id=1)=0";
export const allowed = (project: string, roles = "\'owner\',\'manager\'") =>
  `EXISTS(SELECT 1 FROM members m WHERE m.project=${project} AND m.user=? AND m.role IN (${roles})) AND ${ready}`;
export const staff = "'owner','manager','operator'";
export const all = staff + ",'viewer'";
