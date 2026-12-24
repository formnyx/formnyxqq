# Formnyx build checklist

Follow in order. Mark work complete only after recording the test and result in [evidence](verification/evidence.md). A local check cannot close a live gate. Keep credentials and private submission data out of commits.

## Cloudflare setup · 24 December 2026

- [x] Remove the required key fields, generate independent Worker secrets on first deploy and keep them stable across updates.
- [x] Guide the owner through one-time verification in D1 Studio. Test expiration, claim, removal and mobile layout locally.
- [x] Check a build without local keys. Upgrade the existing Free sandbox through the deploy script and verify sign-in with its original owner.
- [ ] Complete a fresh account deployment from the button through owner sign-in. See G00 below.

## Interface and discovery · 24 December 2026

- [x] Use Astryx components in the dashboard. Add workspace search, form filters, desktop and mobile previews, and reduced motion.
- [x] Check responsive layouts, keyboard navigation, simulated mailbox activation and the project demo. Verify the production build loads the dashboard and Studio separately.
- [x] Publish sourced plan comparisons, an HTML migration guide and a social preview. Run the sharing and metadata checks.
- [ ] Apply the [prepared repository settings](docs/discovery.md) with an owner session. Measure visits, clones and first successful submissions after publication.

## Verified increments · 23 December 2026

- [x] Add Cloudflare’s deploy button, document setup and test the deployment URL, deployment scripts and resource mapping.
- [x] Add project-owner setup for Amazon SES, Cloudflare Email and Resend. Exercise signing, provider responses, encrypted settings, code verification, delivery and disconnect with simulated providers.
- [x] Publish repository guides, example HTML, screenshots and a static project page with search metadata and a local demo. Check five viewport widths.
- [x] Check the published README, Cloudflare repository handoff, and local installation from tracked files. Verify invalid keys and incomplete migrations block readiness.
- [x] Generate and test canonical, sitemap, robots and social metadata for a chosen public site origin.
- [ ] Publish the project site on the approved domain. Confirm the public site can be indexed.
- [ ] Verify new-account creation through Cloudflare’s button and delivery to approved real mailboxes. Confirm DNS and provider access first.
- [x] E00 · Build and exercise the Worker, static app, D1, scheduled handler, queue and guarded setup. Deploy to dedicated Free test resources with Wrangler.
- [x] E01 · Local two-browser session revocation and single-use password recovery. Verify old password denial.
- [x] E02 · Prove 20 concurrent identical submissions converge, repeated receipts survive trash/restore, and a stale bulk action changes zero rows.
- [x] E03 · Apply four additive migrations to an existing isolated installation. Read its original response and retry its original key.
- [x] E04–06 · Exercise private invitation, viewer export denial, removal, inbox, tags, filtering, bulk status and test isolation.
- [x] E07 · Test fixed-provider validation and acceptance with fakes. Test duplicate queue consumption, stale leases, cancellation and fencing with SQLite.
- [x] E09–10 · Publish a template, collect without JavaScript, revise rules and verify the live tags and status against test input.
- [x] E16 · Simulate a dropped successful response in Edge. Verify the automatic retry reuses the nonce and returns HTTP 200.
- [x] E17 · Exercise scoped device enrollment, baseline, changes, acknowledgements, epoch mismatch and revocation locally. Check offline transactions from an independent SQLite reader.
- [x] E17 · Sync the synthetic Free deployment twice, reopen the local copy offline and verify a revoked credential is rejected.
- [x] E04 · Revoke a pending invitation and verify account creation is denied.
- [x] E17 · Freeze the local Worker, prevent intake during capture, enforce export scope and retire the export credential. Create and verify a synthetic encrypted kit and reconstruct a quarantined SQLite copy.
- [x] E17 · Repeat encrypted export from the Free sandbox, reopen offline, verify no historical sends, then confirm live login and duplicate protection.

## Next work

1. Complete the credential, tenant and authorization matrix, invitation lifecycle, owner transfer, audit coverage and abuse controls. Measure sign-in, ingestion and queue cost on the intended plan.
2. Finish delivery diagnostics, reminder episodes, broader rule conditions, retention, trash for parent objects, capacity warnings, accessibility and update checks.
3. Complete new-installation and response-only restore tooling, cross-account activation and rollback drills. Verify the supported operating systems and both deployment paths.
4. Run the release gates below, capture results on a single candidate and obtain explicit approval before collecting customer data. Optional features stay disabled until their gates pass.

## R0 · Feasibility

- [x] E00 · Build one Hono Worker with React/Vite, D1, queue, scheduled handler, rate limits and guarded setup. Check migrations, builds, static routing and local requests.
- [ ] G00 · Test clean GitHub Deploy button installation on Free, then separately authorized Paid. Check automatic keys, missing secrets, generated resource identities, collision handling, isolated previews and rollback.
- [ ] E01 / G01 · Measure supported password login on both plans. Prove Access alternative if needed. Verify identity, invitation, fresh authentication, recovery and session revocation on two devices.
- [ ] E02 / G02–G04 · Prove guarded tenant access, concurrent retries, atomic submission and outbox, fenced delivery and recovery under injected failures.
- [ ] E03 / G06 · Upgrade a disposable installation while accepting writes. Roll back code and rehearse isolated restoration.
- [ ] E15 · Prove incremental capture, durable local copy, encrypted kit and independent restore feasibility before locking architecture.

## R1 · Private alpha

- [ ] E04 · Claim, login, organizations, projects, invitations, scoped roles, audit, account recovery.
- [ ] E05 · External endpoints, versioned validation, tests, browser and JSON clients, origin and abuse controls.
- [ ] E06 · Inbox, filters, assignment, status, notes, tags, bulk changes and scoped exports.
- [ ] E07 / G05 · In-app notifications, configured email and one fixed webhook, delivery diagnostics and safe replay.
- [ ] E08 · Setup, health, alpha documentation, alpha security, restore and usage checks.

## R2 · Public V1

- [ ] E09 · Accessible Studio, templates, draft autosave, preview, immutable publication, hosted pages and iframes. Exercise F01–F10.
- [ ] E10 · Versioned rules, dry runs, analytics, budgets. Require G09 before offering optional AI.
- [ ] E11 · Client view, privacy controls, retention and owner-reviewed updates with rollback checks.
- [ ] E16 / G11 · Safety Net SN01–SN07 including trash, reminders, health and same-attempt retry.
- [ ] E17 / G11–G12 · DP01–DP09 including scoped sync, offline CLI, encrypted kit, both restore drills, epoch rotation and no historical sends.
- [ ] E12 · Repeat G00–G08, G11–G12, T01–T21 and browser, accessibility, security and cost reviews on the candidate. Record limitations and obtain owner release approval.

## Expansion after release

- [ ] E13 · Cloudflare R2 attachments only after G10, plus blueprints, handover and advanced Studio as needed.
- [ ] E14 · Evaluate workflows, realtime, semantic search, SDK and partitioning against measured demand.
