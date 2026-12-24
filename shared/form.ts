import { rule } from "./rules.ts";
import { z } from "zod";
export const types = [
  "text",
  "textarea",
  "email",
  "phone",
  "url",
  "number",
  "date",
  "checkbox",
  "consent",
  "radio",
  "select",
  "checkbox_group",
] as const;
const unsafe = [
  "__proto__",
  "constructor",
  "prototype",
  "cf-turnstile-response",
];
export const field = z
  .object({
    key: z
      .string()
      .regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/)
      .refine((k) => !unsafe.includes(k)),
    label: z.string().trim().min(1).max(120),
    type: z.enum(types),
    required: z.boolean(),
    options: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
  })
  .strict();
export const schema = z
  .object({
    name: z.string().trim().min(1).max(100),
    description: z.string().max(1000),
    hosted: z.boolean(),
    embed: z.boolean(),
    strict: z.boolean(),
    fields: z.array(field).max(50),
    success: z.string().trim().min(1).max(240),
    submit: z.string().trim().min(1).max(50),
    theme: z.enum(["light", "dark", "system"]),
    origins: z
      .array(
        z
          .string()
          .max(250)
          .refine((x) => {
            try {
              const u = new URL(x);
              return u.origin === x && u.protocol === "https:";
            } catch {
              return false;
            }
          }),
      )
      .max(20),
    rules: z.array(rule).max(20).optional(),
    autoAssign: z.string().max(128).nullable(),
  })
  .strict()
  .refine(
    (v) =>
      v.rules?.every((r) =>
        v.fields.some(
          (f) =>
            r.field === f.key &&
            (!["above", "below"].includes(r.op) || f.type === "number"),
        ),
      ) ?? true,
    "Rules must use existing fields. Numeric comparisons require a number field.",
  )
  .refine(
    (v) => new Set(v.fields.map((f) => f.key)).size === v.fields.length,
    "Duplicate field key",
  )
  .refine(
    (v) =>
      v.fields.every(
        (f) =>
          !choices(f.type) ||
          (!!f.options?.length && new Set(f.options).size === f.options.length),
      ),
    "Choices must be unique and nonempty",
  );
export const choices = (type: string) =>
  ["select", "radio", "checkbox_group"].includes(type);
export type Config = z.infer<typeof schema>;
export type Field = z.infer<typeof field>;
export const utf8 = new TextEncoder();
export function validKey(k: string) {
  return (
    !!k &&
    utf8.encode(k).length <= 128 &&
    !unsafe.includes(k) &&
    !k.startsWith("_form_") &&
    !/[\x00-\x1f\x7f]/.test(k)
  );
}
export function canonical(x: unknown): string {
  if (Array.isArray(x)) return "[" + x.map(canonical).join(",") + "]";
  if (x && typeof x === "object")
    return (
      "{" +
      Object.keys(x)
        .sort()
        .map(
          (k) =>
            JSON.stringify(k) +
            ":" +
            canonical((x as Record<string, unknown>)[k]),
        )
        .join(",") +
      "}"
    );
  return JSON.stringify(x);
}
export function normalize(
  config: Config,
  input: Record<string, unknown>,
  html = false,
) {
  const errors: Record<string, string> = Object.create(null);
  const result: Record<string, unknown> = Object.create(null);
  let count = 0;
  function bounded(x: unknown, d: number): boolean {
    if (typeof x === "string") return utf8.encode(x).length <= 8192;
    if (typeof x === "number")
      return Number.isFinite(x) && Math.abs(x) <= Number.MAX_SAFE_INTEGER;
    if (!x || typeof x !== "object")
      return x === null || typeof x === "boolean";
    if (d > 5) return false;
    if (Array.isArray(x))
      return x.length <= 100 && x.every((a) => bounded(a, d + 1));
    return Object.entries(x).every(
      ([k, v]) => ++count <= 100 && validKey(k) && bounded(v, d + 1),
    );
  }
  if (!bounded(input, 1))
    errors._form = "Unsupported key, number, length or depth";
  for (const [k, v] of Object.entries(input)) {
    if (config.fields.some((f) => f.key === k)) continue;
    if (config.strict || !validKey(k)) errors[k] = "Unexpected field";
    else result[k] = v;
  }
  for (const f of config.fields) {
    const k = f.key;
    let v: unknown = Object.hasOwn(input, k) ? input[k] : undefined;
    const invalid = () => {
      errors[k] = "Check " + f.label;
    };
    if (f.type === "checkbox" || f.type === "consent") {
      if (v === undefined) v = false;
      if (html && typeof v === "string" && ["on", "true", "false"].includes(v))
        v = v !== "false";
      if (typeof v !== "boolean" || (f.required && !v)) invalid();
    } else if (f.type === "checkbox_group") {
      if (v === undefined) v = [];
      if (html && typeof v === "string") v = [v];
      if (
        !Array.isArray(v) ||
        new Set(v).size !== v.length ||
        (f.required && !v.length) ||
        v.some((item) => !f.options?.includes(item))
      )
        invalid();
    } else {
      if (typeof v === "string" && !["text", "textarea"].includes(f.type))
        v = v.trim();
      if (
        v === undefined ||
        (v === "" && !["text", "textarea"].includes(f.type))
      ) {
        if (f.required) invalid();
        continue;
      }
      if (f.type === "number") {
        if (
          typeof v === "string" &&
          /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v)
        )
          v = Number(v);
        if (
          typeof v !== "number" ||
          !Number.isFinite(v) ||
          Math.abs(v) > Number.MAX_SAFE_INTEGER
        )
          invalid();
      } else if (typeof v !== "string" || (f.required && !v.trim())) invalid();
      else if (choices(f.type) && !f.options?.includes(v)) invalid();
      else if (f.type === "textarea") v = v.replace(/\r\n?/g, "\n");
      else if (
        f.type === "email" &&
        (!z.email().safeParse(v).success || utf8.encode(v).length > 254)
      )
        invalid();
      else if (f.type === "phone" && !/^[^\x00-\x1f\x7f]{1,64}$/.test(v))
        invalid();
      else if (f.type === "url" && !z.httpUrl().safeParse(v).success) invalid();
      else if (f.type === "date" && !z.iso.date().safeParse(v).success)
        invalid();
    }
    result[k] = v;
  }
  if (Object.keys(errors).length) return { errors };
  const payload = canonical(result);
  if (utf8.encode(payload).length > 131072)
    return { errors: { _form: "Response too large" } };
  return { payload };
}
