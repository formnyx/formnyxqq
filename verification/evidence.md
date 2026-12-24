# Verification record

## 24 December 2026 · Cloudflare setup

| Environment | Exercise | Result |
|---|---|---|
| Clean source archive on Windows, Node 24 | Installed the lockfile with no local keys. Ran 19 Node tests, TypeScript, the production build and Wrangler dry run. Ran a second Wrangler dry run using automatically generated secrets and simulated empty bindings. The output contained neither key and the temporary file was removed. | PASS |
| Deployment tests | Exercised the initial lock against SQLite with all ten migrations. Covered competing builds, an upload failure, a later retry, denied access, partial bindings and a claimed installation missing its original key. | PASS |
| Local Worker and Edge | Ran `npm run verify` with five Python tests and both browser suites. The status response excluded the code. Repeated visits kept the code stable. Invalid, expired and superseded codes failed. The browser used a code read from local D1, signed in and verified deletion. Tested setup at five widths from 320 to 1366 pixels. | PASS |
| Existing Cloudflare Free sandbox | Applied migration 0010 and published with the new command. Verified the original secret names remained, the owner was still set and the setup table was empty. Signed in with the existing synthetic account, checked mobile navigation, opened Studio and signed out. | PASS |

The live test covered an existing installation. The first-deploy tests used local D1 and a dry run. New-account provisioning via the Cloudflare button is still an open release check.

## 24 December 2026 · Interface and discovery

| Environment | Exercise | Result |
|---|---|---|
| Windows, Node 24 and Edge | `npm run verify` passed 15 Node tests, five Python tests with age, TypeScript, production build, Wrangler dry run, static site and local Worker browser suites. The suite deliberately rejects invalid passwords and backup keys. | PASS |
| Local Worker | Checked setup, workspace, forms, Studio, inbox and alerts at 320, 390, 768, 1024 and 1366 pixels. Tested the workspace dialog, keyboard search, Enter selection, form filtering and the desktop/mobile switch. Checked the layout after correcting crowded tabs and clipped filters. | PASS |
| Static site | Tested both deploy links, local demo, comparison and FAQ. Checked normal and reduced motion and both successful and denied clipboard access with a simulated clipboard. No external demo requests. Verified a 1280 × 640 share image below 1 MB. | PASS |
| Clean copy of the staged files | Installed 149 dependencies from the lockfile, applied all nine local migrations, and ran `npm run check` with 15 passing tests and a successful dry run. npm reported zero known vulnerabilities. | PASS |
| Cloudflare Free sandbox | Verified health, demo, deployment links and preview noindex header. Signed in with a synthetic owner, navigated to Alerts using keyboard search, selected Forms on mobile, opened Studio and signed out. Checked that dashboard and Studio scripts loaded on demand. No page errors or off-origin requests observed. | PASS |
| Vite production output | The initial script went from 775.08 kB with the new UI in one bundle to 233.03 kB after splitting. Gzipped entry size was 74.12 kB. Dashboard and Studio scripts load separately. These are bundle sizes, not a network speed test. | PASS |

The comparison uses provider pages checked on 23 December. No conversion, search position or social reach data have been collected. See the [measurement plan](../docs/discovery.md).

## 23 December 2026 · Deployment and email updates

| Environment | Exercise | Result |
|---|---|---|
| Windows, Node 24 | 15 Node tests, TypeScript, Vite production build, Wrangler dry run, local documentation links, deployment URL and binding checks | PASS |
| Clean Windows checkout | Installed dependencies with `npm ci`, generated fresh keys with `npm run setup`, and applied all nine migrations. `npm run verify` passed the Node, build, dry run, five Python, site and Edge browser checks together | PASS |
| Published GitHub repository | README rendered the badge and both product screenshots. The badge opened Cloudflare sign-in with the deploy flow and `formnyx/formnyx` repository in the URL. No account or resources created through the button | PASS |
| Readiness and setup | Readiness and setup returned 503 for an incomplete database, missing or invalid keys, reused keys and a changed master key or origin. Valid fresh and claimed installs returned 200. The claimed installation could omit the bootstrap secret | PASS |
| Generated public site | Verified the canonical URL, Open Graph URL, social image, structured data, sitemap, robots file and isolated output directory. Rejected non-HTTPS origins, embedded credentials, paths and query strings. Used an example origin only | PASS |
| Local email binding and Edge | Rejected a second send inside 30 seconds, blocked even the correct code after five errors, reconnected and activated with a fresh code. Confirmed one automatic alert for a live response. Repeated after making the test wait for the simulator’s asynchronous mail files | PASS |
| Mock HTTP transports | Signed SES v2 region and sender, Resend delivery key reuse, Cloudflare REST queued, delivered, bounced and suppressed results, rejection, redirects, throttling and lost responses | PASS |
| Edge and local Worker with nine migrations | Saved a synthetic provider, checked redaction and access denial, switched providers in the UI, rejected incorrect and reused codes, verified a local mailbox, sent one simulated alert, skipped staff tests and disconnected successfully | PASS |
| Edge and local Worker | Owner-only snapshot credentials and destination secrets excluded from export. Prior browser regression tests passed | PASS |
| Windows, Python 3.14 and age v1.4.0 | All five backup and encrypted offline reconstruction tests passed with the updated schema | PASS |
| Static site in Edge | 320, 390, 768, 1024 and 1366 pixel viewport checks, sample submission toggle, no external demo requests, correct Cloudflare button destination | PASS |
| Cloudflare Free sandbox | Migration 0009 and new Worker deployed. Saved and disconnected synthetic Cloudflare, SES and Resend configurations. Secrets redacted, activation denied without proof, zero outbound messages and existing alert state unchanged. Rechecked preview, health and login after deployment | PASS |

Provider network requests were mocked or captured by the local email binding. No message was sent to a real mailbox. Real provider accounts, domain verification, deliverability, a clean-account button installation, and paid-plan tests require separate evidence.

## 23 December 2026 · Isolated development candidate

| Environment | Exercise | Result |
|---|---|---|
| Windows, Node 24 | Eight tests, generated Worker types, TypeScript, Vite bundles and Wrangler dry run | PASS |
| Node with SQLite and mocked providers | Rolled back insertion, test exclusion, scope, duplicate queue wake, stale lease, stale fence, trash and disabled destinations. Slack path, no redirects, email address change, unknown results and throttling | PASS |
| Local Wrangler and headless Edge | All seven migrations, workspace, mobile HTML, duplicate storm, trash, viewer permissions, vault baseline and changes, stale ack, revoked device | PASS |
| Local Edge | Dropped a committed 201. The automatic second request used the original nonce and returned 200. New published rule revision added the expected tag and status. A stale two-row edit updated neither row, then a fresh edit changed both | PASS |
| Local separate browser contexts | Sign out other device, single-use offline recovery, old session and password rejected, new login succeeds | PASS |
| Windows Python 3.14 | Three offline tests for durable progress before ack, purge, rollback on gap, wrong scope and changed epoch | PASS |
| Cloudflare Free sandbox | Initial cron and queue probe observed in D1. One synthetic submission produced one completed assignment | PASS |
| Cloudflare Free sandbox | Applied migrations 0004–0007. Reused the original synthetic key twice after upgrade, obtained HTTP 200 twice and found one original record. Hosted Edge login and inbox succeeded | PASS |
| Hosted Worker and Python companion | Default urllib client encountered a Cloudflare 1010 rejection. After adding the product User-Agent, synced twice over HTTPS, reopened SQLite offline, checked integrity and one original synthetic response, revoked the test device, confirmed 401 and restored the prior capture setting | PASS |
| Local Worker and Edge | Eighth migration, revoked invitation denied before signup, owner export, HTTP 503 while frozen, denied access to the account table, projected users exclude credentials, freeze release, old token returned 401 and original retry returned 200 | PASS |
| Windows Python 3.14 and age v1.4.0 | Five tests including the previous three. Accepted a verified encrypted round trip, rejected wrong identity, altered data, unexpected secret column and output collision. Rebuilt original trash with no active users or assignment jobs | PASS |
| Free sandbox → separate offline database | Used the Python client over HTTPS to create, decrypt and verify a snapshot. Source returned to service within the 9.8-second create-and-check run. Reconstructed a second time with a fresh local installation ID and the original synthetic response, zero active forms, sessions, deliveries and assignment jobs. Checked login, health and two retries afterward | PASS |

Reproduce the local suites using the [README](../README.md). Provider tests send no external messages. This record covers the named checks only. Costs under load, provider delivery, fresh-account provisioning, cross-platform restore, security review and public release approval remain open.

## 22 December 2026 · Development build

| Environment | Exercise | Result |
|---|---|---|
| Windows, Node 24 | Local Wrangler D1, initial three migrations | PASS |
| Local | TypeScript, Vite production bundles, Wrangler deployment dry run | PASS |
| Node test runner | Canonical values, strict validation, reserved keys, byte and depth bounds | PASS |
| Headless Edge, local Worker | Owner claim, login, publish, mobile HTML without JS, inbox, trash and restore | PASS |
| Local Worker | Twenty identical concurrent JSON submissions produced one 201 and nineteen 200 responses with the same ID. Changed payload returned 409 and deleted record returned 410 | PASS |
| Local Worker | Viewer invitation, scoped read, export denial and access removal on next read | PASS |
| Cloudflare disposable Worker | Direct Wrangler deployment with dedicated D1, queue, scheduler, two rate limits, static assets and separate secrets | PASS |
| Cloudflare disposable Worker | Root, readiness, secret-backed claim, authenticated project, create/publish, hosted link, 201 then 200 for same key, single record in inbox and logout | PASS |

These runs use disposable data. Direct Wrangler provisioning does not establish button provisioning or successful upgrades. No load or failure-injection run against a customer installation. See [todo](../todo.md) for outstanding gates. No public release sign-off.
