import { z } from "zod";
export const tag = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(
    /^[\p{L}\p{N} _-]+$/u,
    "Use letters, numbers, spaces, underscores or hyphens for tags.",
  );
export const tags = z
  .array(tag)
  .max(20)
  .transform((list) => [...new Set(list)]);
export const rule = z
  .object({
    field: z.string().min(1).max(64),
    op: z.enum(["equals", "contains", "exists", "above", "below"]),
    value: z.string().max(240),
    action: z.enum(["tag", "status"]),
    target: z.string().max(32),
  })
  .strict()
  .refine(
    (r) =>
      r.action === "tag"
        ? tag.safeParse(r.target).success
        : ["new", "in_progress", "resolved", "archived"].includes(r.target),
    "Choose a valid status or tag.",
  )
  .refine(
    (r) =>
      r.op === "exists" ||
      (r.value.trim().length > 0 &&
        (!["above", "below"].includes(r.op) ||
          Number.isFinite(Number(r.value)))),
    "Add a comparison value.",
  );
export type Rule = z.infer<typeof rule>;
export function evaluate(
  rules: Rule[] | undefined,
  data: Record<string, unknown>,
) {
  let status = "new";
  const tags = new Set<string>();
  const matched: number[] = [];
  rules?.forEach((r, i) => {
    const raw = Object.hasOwn(data, r.field) ? data[r.field] : null;
    const values = Array.isArray(raw) ? raw : [raw];
    const match = values.some((value) => {
      if (value == null || value === "" || typeof value === "object")
        return false;
      if (r.op === "exists") return true;
      if (r.op === "equals") return String(value) === r.value;
      if (r.op === "contains") return String(value).includes(r.value);
      if (typeof value !== "number" || !Number.isFinite(value)) return false;
      return r.op === "above"
        ? value > Number(r.value)
        : value < Number(r.value);
    });
    if (!match) return;
    matched.push(i + 1);
    if (r.action === "status") status = r.target;
    else tags.add(r.target.trim());
  });
  return { status, tags: [...tags], matched };
}
