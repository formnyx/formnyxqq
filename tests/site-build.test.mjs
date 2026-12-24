import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

test("only the public site uses its deployment origin for search and sharing", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "formnyx-site-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const build = (url) =>
    spawnSync(process.execPath, [resolve("scripts/build-site.mjs"), url], {
      cwd,
      encoding: "utf8",
    });
  for (const url of [
    "http://forms.example.org",
    "https://a@forms.example.org",
    "https://forms.example.org/app",
    "https://forms.example.org/?secret=example",
  ])
    assert.notEqual(build(url).status, 0);
  assert.deepEqual(readdirSync(cwd), []);
  const root = "https://forms.example.org/";
  const result = build(root);
  assert.equal(result.status, 0, result.stderr);
  const read = (file) => readFileSync(join(cwd, "site-dist", file), "utf8");
  const html = read("index.html");
  assert.ok(html.includes('rel="canonical" href="' + root + '"'));
  assert.ok(html.includes('property="og:url" content="' + root + '"'));
  assert.equal(html.split(root + "assets/social.png").length - 1, 3);
  const schema = JSON.parse(
    html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1],
  );
  assert.equal(schema.url, root);
  assert.ok(read("sitemap.xml").includes("<loc>" + root + "</loc>"));
  assert.ok(read("robots.txt").includes("Sitemap: " + root + "sitemap.xml"));
  assert.doesNotMatch(html, /noindex|raw\.githubusercontent\.com|workers\.dev/);
  assert.deepEqual(readdirSync(join(cwd, "site-dist")).sort(), [
    "assets",
    "demo.js",
    "index.html",
    "robots.txt",
    "sitemap.xml",
    "styles.css",
  ]);
});
