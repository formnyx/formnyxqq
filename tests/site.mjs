import { chromium } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || undefined,
});
try {
  const page = await browser.newPage();
  const requests = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("file:")) requests.push(r.url());
  });
  // Avoid touching a developer's clipboard during the sharing check.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value) => {
          window.sharedUrl = value;
        },
      },
    });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(pathToFileURL(resolve("site/index.html")).href);
  for (const width of [1366, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      "Page overflows at " + width,
    );
    await page.getByRole("button", { name: /Try a sample/ }).click();
    await page
      .getByRole("heading", { name: "Team inbox", exact: true })
      .waitFor();
    await page.getByRole("button", { name: /Back to sample/ }).click();
  }
  const links = page.getByRole("link", { name: "Deploy to Cloudflare" });
  assert.equal(await links.count(), 2);
  for (const item of await links.all())
    assert.equal(
      await item.getAttribute("href"),
      "https://deploy.workers.cloudflare.com/?url=https://github.com/formnyx/formnyx",
    );
  assert.equal(await page.locator("#compare tbody tr").count(), 4);
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
  assert.ok(
    await page.getByRole("heading", { name: /Keep the form/ }).isVisible(),
  );
  await page.getByText("How does Formnyx compare?").scrollIntoViewIfNeeded();
  await page.getByText("Can I try Formnyx", { exact: false }).click();
  await page.getByRole("link", { name: "See what was tested." }).waitFor();
  await page.getByRole("button", { name: "Copy project link" }).click();
  assert.equal(
    await page.evaluate(() => window.sharedUrl),
    "https://github.com/formnyx/formnyx",
  );
  await page.getByText("Project link copied").waitFor();
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", { value: undefined }),
  );
  await page.getByRole("button", { name: "Copy project link" }).click();
  assert.equal(
    await page.locator("#copied").innerText(),
    "https://github.com/formnyx/formnyx",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.reload();
  await page.locator(".statement").scrollIntoViewIfNeeded();
  await page.locator(".statement:not(.waiting) h2 span").first().waitFor();
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.deepEqual(requests, []);
  console.log("Five widths, deployment target and local-only demo passed.");
  if (process.argv.includes("--cover")) {
    await page.reload();
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.addStyleTag({
      content: `header{border:0}.nav nav,.links,.note{display:none}.nav{min-height:104px}.nav .brand{font-size:34px}.brand img{width:42px;height:42px}
.github{border:0;padding:0;font-size:21px!important}.github span{display:none}.github:after{content:" / formnyx / formnyx";font-weight:450;color:#425575}
.hero-content{padding:16px 0 80px;gap:4%}.intro h1{font-size:84px}.intro .eyebrow{font-size:18px}.intro>p{font-size:24px;max-width:550px}.hero{height:536px}.ribbons{height:536px}`,
    });
    await page.screenshot({ path: "site/assets/social.png" });
  }
} finally {
  await browser.close();
}
