import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";

const read = (file) => readFileSync(file, "utf8");
const base = "https://github.com/formnyx/formnyx";
const button = "https://deploy.workers.cloudflare.com/?url=" + base;
for (const file of ["README.md", "docs/deploy.md", "site/index.html"])
  assert.ok(read(file).includes(button), "Missing deploy target in " + file);
const pkg = JSON.parse(read("package.json"));
const wrangler = JSON.parse(
  read("wrangler.jsonc").replace(/,(\s*[}\]])/g, "$1"),
);
assert.equal(wrangler.preview_urls, false);
assert.equal(wrangler.d1_databases[0].binding, "DB");
assert.equal(
  wrangler.queues.producers[0].queue,
  wrangler.queues.consumers[0].queue,
);
assert.ok(
  !wrangler.d1_databases[0].database_id ||
    wrangler.d1_databases[0].database_id !== "replace-me",
  "Set a real generated binding in your copy",
);
assert.equal(pkg.scripts.deploy, "node scripts/deploy.mjs");
assert.equal(
  pkg.scripts["db:migrate"],
  "wrangler d1 migrations apply DB --remote",
);
// Deploy to Cloudflare treats example environment files as required inputs.
for (const file of [".dev.vars.example", ".env.example"])
  assert.ok(!existsSync(file), file + " would introduce deployment prompts");
for (const name of [
  "APP_MASTER_KEY",
  "BOOTSTRAP_SECRET",
  "FORMNYX_SETUP_KEY",
]) {
  assert.equal(pkg.cloudflare.bindings[name], undefined);
  assert.equal(wrangler.vars?.[name], undefined);
}
for (const folder of [".", "docs", "verification"]) {
  for (const name of readdirSync(folder).filter((x) => x.endsWith(".md"))) {
    const path = resolve(folder, name);
    for (const match of read(path).matchAll(/\]\(([^\s)]+)\)/g)) {
      const link = match[1].split("#")[0];
      if (!link || link.startsWith("http")) continue;
      assert.ok(
        existsSync(resolve(dirname(path), link)),
        name + " links to missing " + link,
      );
    }
  }
}
const html = read("site/index.html");
const schema = JSON.parse(
  html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1],
);
assert.equal(schema.codeRepository, base);
for (const [, asset] of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
  if (!asset.startsWith("https:"))
    assert.ok(
      existsSync(resolve("site", asset)),
      "Missing site asset " + asset,
    );
}
const card = readFileSync("site/assets/social.png");
assert.deepEqual([card.readUInt32BE(16), card.readUInt32BE(20)], [1280, 640]);
assert.ok(card.length < 1000000);
for (const path of ["README.md", "docs/compare.md", "site/index.html"]) {
  const doc = read(path);
  for (const source of [
    "https://help.formspree.io/articles/account-management/account-limits",
    "https://web3forms.com/pricing",
    "https://formspark.io/pricing",
  ])
    assert.ok(
      doc.includes(source),
      path + " needs a comparison source for " + source,
    );
  assert.doesNotMatch(doc, /\bunlimited (?:form )?submissions\b/i);
}
assert.match(read("index.html"), /noindex/);
console.log(
  "Deploy links, automatic key setup, queue mapping, local docs and project metadata verified.",
);
