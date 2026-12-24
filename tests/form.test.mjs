import { evaluate, rule } from "../shared/rules.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { normalize, canonical } from "../shared/form.ts";
const config = {
  strict: true,
  fields: [
    { key: "rating", type: "number", required: true },
    { key: "agree", type: "consent", required: true },
    { key: "date", type: "date" },
    { key: "tags", type: "checkbox_group", options: ["a", "b"] },
  ],
};
test("rules match typed inputs in order, deduplicate tags and ignore absent keys", () => {
  const base = {
    field: "rating",
    op: "above",
    value: "2",
    action: "tag",
    target: "review",
  };
  const update = {
    field: "agree",
    op: "exists",
    value: "",
    action: "status",
    target: "in_progress",
  };
  const rules = [base, base, update, { ...update, target: "resolved" }].map(
    (x) => rule.parse(x),
  );
  assert.deepEqual(evaluate(rules, { rating: 3, agree: false }), {
    matched: [1, 2, 3, 4],
    tags: ["review"],
    status: "resolved",
  });
  assert.deepEqual(evaluate(rules, { rating: "3" }).matched, []);
});
test("identical HTML and JSON normalize identically", () => {
  const html = normalize(
    config,
    { rating: "0.10", agree: "on", tags: "a" },
    true,
  );
  const json = normalize(config, { agree: true, tags: ["a"], rating: 0.1 });
  assert.equal(html.payload, '{"agree":true,"rating":0.1,"tags":["a"]}');
  assert.equal(json.payload, html.payload);
});
test("invalid date, option, required consent, unsafe number and unknown key", () => {
  for (const input of [
    { agree: false },
    { date: "2025-02-29" },
    { rating: 9007199254740992 },
    { tags: ["a", "a"] },
    { tags: ["b", "x"] },
    { unexpected: true },
  ]) {
    assert.ok(normalize(config, { rating: 1, agree: true, ...input }).errors);
  }
});
test("nested reserved names, depth, Unicode bytes, integer-like key order", () => {
  const flex = { fields: [], strict: false };
  for (const x of [
    JSON.parse('{"a":{"__proto__":1}}'),
    { a: { b: { c: { d: { e: [] } } } } },
    { a: "🎈".repeat(2049) },
  ])
    assert.ok(normalize(flex, x).errors);
  assert.equal(canonical({ 2: 1, 10: 2 }), '{"10":2,"2":1}');
});
