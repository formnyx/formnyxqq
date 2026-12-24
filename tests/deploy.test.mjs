import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { deploy } from "../scripts/deploy.mjs";

function install(t, secrets = [], rejectUpload = false) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const calls = [];
  let temporary;
  const run = (args, capture) => {
    calls.push(args);
    const [cmd, sub] = args;
    if (cmd === "d1" && sub === "migrations") {
      assert.deepEqual(args, ["d1", "migrations", "apply", "DB", "--remote"]);
      if (
        !db
          .prepare("SELECT 1 FROM sqlite_master WHERE name='installation'")
          .get()
      ) {
        for (const file of readdirSync("migrations")
          .filter((f) => f.endsWith(".sql"))
          .sort())
          db.exec(readFileSync("migrations/" + file, "utf8"));
      }
    } else if (cmd === "secret") {
      assert.equal(capture, true);
      return typeof secrets === "function"
        ? secrets()
        : secrets.map((name) => ({ name, type: "secret_text" }));
    } else if (cmd === "d1" && sub === "execute") {
      assert.equal(capture, true);
      assert.ok(args.includes("--remote"));
      return [{ success: true, results: db.prepare(args.at(-1)).all() }];
    } else if (cmd === "deploy") {
      assert.ok(args.includes("--keep-vars"));
      if (args.includes("--secrets-file")) {
        temporary = args.at(-1);
        if (process.platform !== "win32")
          assert.equal(statSync(temporary).mode & 0o777, 0o600);
        const values = JSON.parse(readFileSync(temporary, "utf8"));
        assert.deepEqual(Object.keys(values).sort(), [
          "APP_MASTER_KEY",
          "FORMNYX_SETUP_KEY",
        ]);
        for (const value of Object.values(values)) {
          assert.match(value, /^[A-Za-z0-9_-]{43}$/);
          assert.ok(!JSON.stringify(calls).includes(value));
        }
        assert.notEqual(values.APP_MASTER_KEY, values.FORMNYX_SETUP_KEY);
        if (rejectUpload) throw Error("upload failed");
      }
    } else assert.fail("Unexpected command");
  };
  return {
    run,
    db,
    calls,
    cleaned: () => temporary !== undefined && !existsSync(temporary),
  };
}

test("empty install provisions two private secrets once and excludes overlapping builds", (t) => {
  const target = install(t);
  deploy(target.run);
  assert.ok(target.cleaned());
  assert.deepEqual(
    target.calls.map((a) => a[0]),
    ["d1", "secret", "d1", "secret", "deploy"],
  );
  assert.throws(() => deploy(target.run), /deployment in progress/);
  assert.equal(target.calls.filter((a) => a[0] === "deploy").length, 1);
});

test("existing master keys survive both old and automatic installations", (t) => {
  for (const secrets of [
    ["APP_MASTER_KEY", "BOOTSTRAP_SECRET"],
    ["APP_MASTER_KEY", "FORMNYX_SETUP_KEY"],
    ["APP_MASTER_KEY"],
  ]) {
    const { run, calls } = install(t, secrets);
    deploy(run);
    assert.deepEqual(calls.at(-1), ["deploy", "--keep-vars"]);
    assert.equal(calls.length, 3);
  }
  let reads = 0;
  const { run, calls } = install(t, () =>
    ++reads === 1 ? [] : [{ name: "APP_MASTER_KEY" }],
  );
  deploy(run);
  assert.deepEqual(calls.at(-1), ["deploy", "--keep-vars"]);
});

test("failed uploads remove temporary files and allow a later retry", (t) => {
  const target = install(t, [], true);
  assert.throws(() => deploy(target.run), /upload failed/);
  assert.ok(target.cleaned());
  target.db.exec("UPDATE installation SET provision_until=0");
  assert.throws(() => deploy(target.run), /upload failed/);
  assert.ok(target.cleaned());
});

test("an unavailable secret list, partial setup or claimed D1 never triggers replacement keys", (t) => {
  for (const result of [
    () => ({}),
    () => [{}],
    () => {
      throw Error("access denied");
    },
    ["FORMNYX_SETUP_KEY"],
    ["BOOTSTRAP_SECRET"],
  ]) {
    const { run, calls } = install(t, result);
    assert.throws(() => deploy(run), /secrets|access denied/);
    assert.equal(calls.length, 2);
  }
  for (const state of [
    "owner='existing'",
    "key_check='existing'",
    "maintenance=1",
  ]) {
    const { run, db, calls } = install(t);
    assert.throws(
      () =>
        deploy((args, capture) => {
          if (args[0] === "secret") db.exec("UPDATE installation SET " + state);
          return run(args, capture);
        }),
      /original master key/,
    );
    assert.equal(calls.length, 3);
  }
});
