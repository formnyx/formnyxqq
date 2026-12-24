# Operating an isolated Formnyx installation

Use synthetic data during evaluation. Keep Worker credentials and any downloaded files outside Git. Check [verification results](verification/evidence.md) and [remaining gates](todo.md) before rollout.

## Setup and access

1. Pin an HTTPS origin before claiming. The Worker records that origin and a master-key check. An origin or key mismatch blocks normal dashboard access. Preserve the Worker and its secrets. The automatic master key cannot be copied from the dashboard. See [key storage](docs/deploy.md#updates-and-key-storage) before deployment if you require an offline copy.
2. Use the one-time code from D1 Studio on new deployments. Local and legacy installs use the bootstrap secret. Confirm sign-in, generate an offline recovery code under **Account**, sign out, and check the account on a second browser. Claiming deletes the owner code. You can remove the setup-only secret after verifying sign-in. Keep the master key.
3. Use a separate project for each team. A project viewer can read response contents. An owner can remove project access under **Members**. Sign out other devices from **Account**. Fresh sign-in is required for sensitive actions after ten minutes.
4. Publish one test form. Confirm submission, repeated receipt, assignment, trash, restore, CSV and JSON. **Safety Net** shows the latest recorded scheduled run and a one-time queue check. A historical probe cannot confirm current queue service. Verify a new assignment after changes.

## Optional outbound notifications

Both channels start disabled. The owner configures one destination of each kind per project. Test and enable them separately. Only a generic notification leaves the application. Never put respondent data into integration settings. New alerts apply only to future live submissions.

- **Email** supports Amazon SES, Cloudflare Email and Resend. Choose a provider under **Alerts**, save the encrypted settings, send a verification email and enter the code. Cloudflare can use a Worker binding or a scoped API token. See [provider setup](docs/email.md).
- **Slack** requires explicit operator opt-in with `ENABLE_SLACK=true`. Enter a Slack incoming webhook in **Alerts**. Only the fixed Slack services URL pattern is supported. The URL is encrypted and never returned to the client.
- **Send test** contacts the real destination. Verify permission before sending. Slack activation requires an accepted test. Email activation also requires the mailbox code. Never enable simulated providers on a live installation.

Each live insert captures its active destinations in the same D1 transaction. A queue wake-up runs immediately after commit. Every five minutes a bounded scan queues up to ten due alerts for the installation. A consumer claims one send with a unique fence and a 60-second lease. A lost response or expired send can mean the provider accepted it. Inspect **Alerts** and reconcile unknown outcomes outside Formnyx. Automatic retry covers explicit HTTP throttling with short retry windows. Confirmed failures may be retried manually while that same destination is active. Removing a destination cancels pending work. In-flight requests can still arrive.

## Local Vault

The optional companion uses Python 3.12 or later and the standard library. Storage is ordinary SQLite on an owner-protected encrypted volume. The tool asks for confirmation and cannot independently verify disk encryption. Use a private non-synced directory. Keep the device token in a password manager. The companion never writes it to the mirror or accepts it as a command-line argument.

1. In **Safety Net**, select the intended organization. Enable capture, enroll a device and copy its one-time token. It can read original live responses across all projects in this organization, including recoverable trash. It expires in 90 days.
2. Choose a new directory on the encrypted volume. Replace `/private/formnyx` below with that path. Run from the repository root and confirm the HTTPS origin and organization ID. Do not include a path or port in the origin.

```sh
python tools/form_vault.py /private/formnyx init
python tools/form_vault.py /private/formnyx sync
python tools/form_vault.py /private/formnyx status
python tools/form_vault.py /private/formnyx check
```

3. Run `sync` again for a partial cycle or to obtain newer changes. Each page and its cursor commit together. The server receives an acknowledgement only after the final local commit. Keep frequent independent copies. Sync propagates deletions, so the current mirror alone cannot recover older data.
4. Offline use requires no token. `list` shows up to 25 records, `export --format jsonl` and `export --format csv` write sensitive plaintext to standard output. Protect the terminal and destination. The mirror excludes staff tests, account secrets, notes, changes to staff workflow and deployment configuration.
5. Revoke the device in **Safety Net** before retiring it. Previously downloaded files remain readable. Disabling capture invalidates the epoch and all its devices. After a cursor gap, epoch change or scope mismatch, preserve the old directory separately and initialize a new one. A mirror cannot recreate an installation.

## Upgrades and incidents

Record the active Worker version, origin, binding IDs, queue consumers and migration list. Use a separate staging database and distinct secrets. Validate old records and a fixed retry key before and after applying additive migrations. Recheck the scheduler, a new assignment, access boundaries and any active alert destinations. Keep preview deployments disconnected from live bindings.

If an upgrade fails, pause affected forms and stop new external effects. Verify database compatibility before restoring the prior Worker version. Leave accepted records in place. A code rollback cannot undo database changes or recall provider actions. Reconcile unknown sends and test intake before reopening. A database restore needs a separate isolated target, disabled delivery, credential rotation, count and content checks, and an explicit cutover decision.

## Encrypted installation snapshot and offline restoration

This procedure pauses intake for the entire installation. Use it only as the installation owner in an approved maintenance window. Verify the scheduler first. Use a private encrypted local volume for the archive, temporary files and reconstructed database. The archive contains personal data, including original submissions and membership metadata.

Install the official [age v1.4.0 tools](https://github.com/FiloSottile/age/releases/tag/v1.4.0). Make both `age` and `age-keygen` available on PATH. Generate a private identity once, outside the repository. Protect it separately and keep a second offline copy. Losing it makes the archive unreadable.

```sh
age-keygen -o /private/identity.txt
python tools/recovery.py create /backups/form-recovery-v1.tar.age --identity /private/identity.txt --origin https://forms.example.org
python tools/recovery.py verify /backups/form-recovery-v1.tar.age --identity /private/identity.txt
python tools/recovery.py restore-offline /backups/form-recovery-v1.tar.age --identity /private/identity.txt --target /private/review.sqlite
```

Substitute your actual paths and origin. Windows accepts drive-qualified paths. The tool prompts for the owner password and a pause confirmation. Use a new destination for each run. Keep the original file intact. Only open archives obtained from a trusted source.

1. The Worker checks fresh owner authentication, rejects active provider sends and near-term trash deadlines, then locks the exported records. Public intake returns HTTP 503. Queue work waits for the write gate. The single-use export session allows bounded reads of explicitly listed fields for 30 minutes. A separate token is used for each session.
2. The tool checks counts and ends the export session before encryption. If a machine loses connectivity before release, the scheduler clears the expired freeze on its next successful run. Check `/healthz` and an original receipt before reopening. A failed scheduler can extend downtime. Never change the maintenance flag alone while an export exists.
3. This version caps the logical data at 1 GiB and each record at 1 MiB. Larger or slower installations need separate capacity validation. Files are UTF-8 JSONL in an uncompressed tar stream, encrypted with age. The manifest lists hashes and exclusions. Verify requires successful decryption, an exact file list, schema version 8, 9 or 10, matching record counts and digests, and a local reconstruction with SQLite integrity and reference checks. Existing outputs are never replaced.
4. The offline database stays in maintenance with a fresh installation ID, forms paused and vault capture off. Review submissions, notes and form versions locally. The `historical` table contains prior users, grants, destination metadata, delivery outcomes and audit history for reference only. No active sessions, authentication secrets, pending jobs or reusable delivery credentials are restored.

Keep the encrypted archive and decryption key separate. This tool does not activate a replacement Cloudflare installation. A new isolated account restore, identity remapping, policy review, retry reconciliation and owner-approved cutover remain release gates. This build has no automatic production upgrade job.
