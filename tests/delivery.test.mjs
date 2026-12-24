import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { deliver, wakeDeliveries } from "../worker/runner.ts";
import { seal } from "../worker/provider.ts";

test("notification jobs are atomic, scoped, fenced and recoverable", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const f of readdirSync("migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort())
    db.exec(readFileSync("migrations/" + f, "utf8"));
  db.exec(`UPDATE installation SET instance='i';
 INSERT INTO orgs VALUES('org','Workspace');
 INSERT INTO projects VALUES('p','org','P'),('other','org','Other');
 INSERT INTO forms(id,project,public,name,draft,created) VALUES ('f','p','test','Form','{}',0);
 INSERT INTO versions VALUES('v','f','{}',0);`);
  let calls = 0;
  const sent = [];
  const env = {
    APP_MASTER_KEY: randomBytes(32).toString("base64url"),
    EMAIL_FROM: "form@example.org",
    EMAIL_TO: "test@example.org",
    EMAIL: {
      send: async () => {
        calls++;
        return { messageId: "ok" };
      },
    },
    JOBS: { sendBatch: async (rows) => sent.push(...rows) },
    DB: {
      prepare(q) {
        return {
          bind(...args) {
            const stmt = db.prepare(q);
            return {
              first: async () => stmt.get(...args),
              run: async () => stmt.run(...args),
              all: () => ({ results: stmt.all(...args) }),
            };
          },
        };
      },
      batch: async (stmts) => stmts.map((stmt) => stmt.all()),
    },
  };
  const key = await seal(
    env.APP_MASTER_KEY,
    "i",
    { id: "x", project: "p", channel: "email" },
    JSON.stringify([env.EMAIL_FROM, env.EMAIL_TO]),
  );
  db.prepare(
    "INSERT INTO destinations VALUES ('x','p','email',?,'active',0,0),('y','other','email','other','active',0,0)",
  ).run(key);
  const submit = (id, test = 0) =>
    db
      .prepare(
        "INSERT INTO submissions(id,project,form,version,test,payload,created) VALUES(?,'p','f','v',?,'{}',0)",
      )
      .run(id, test);
  const job = (id) =>
    db.prepare("SELECT * FROM deliveries WHERE submission=?").get(id);
  submit("test", 1);
  assert.equal(job("test"), undefined);
  db.exec("BEGIN");
  submit("rollback");
  db.exec("ROLLBACK");
  assert.equal(job("rollback"), undefined);
  submit("live");
  await wakeDeliveries(env, Date.now());
  assert.equal(sent.length, 1);
  assert.equal(job("live").destination, "x");
  const id = sent[0].body.deliveryId;
  await Promise.all([deliver(env, id), deliver(env, id)]);
  assert.equal(calls, 1);
  assert.equal(job("live").state, "accepted");
  submit("trash");
  db.exec("UPDATE submissions SET deleted=1 WHERE id='trash'");
  await deliver(env, job("trash").id);
  assert.equal(job("trash").state, "cancelled");
  submit("stale");
  db.exec(
    "UPDATE deliveries SET state='sending',lease=0 WHERE submission='stale'",
  );
  await wakeDeliveries(env, Date.now());
  assert.equal(job("stale").state, "unknown");
  await deliver(env, job("stale").id);
  assert.equal(calls, 1);
  submit("replaced");
  env.EMAIL.send = async () => {
    db.exec(
      "UPDATE deliveries SET fence='different' WHERE submission='replaced'",
    );
    return { messageId: "ok" };
  };
  await deliver(env, job("replaced").id);
  assert.equal(job("replaced").state, "sending");
  submit("disabled");
  db.exec("UPDATE destinations SET state='disabled' WHERE id='x'");
  assert.equal(job("disabled").state, "cancelled");
});
