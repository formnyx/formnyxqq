# Forms, inbox and development

## Navigate the dashboard

Press **Ctrl K** on Windows or Linux, or **⌘ K** on macOS, to search workspace pages. Owners and managers can also open a recent form by name. Press Enter for the first match or Tab to a specific result. Escape closes the dialog. On small screens, choose a section from the page menu below the workspace picker.

In **Forms**, filter the 50 most recent forms by name and status. In Studio, switch the preview between desktop and mobile widths. These controls only change the preview. Your system’s reduced motion setting disables the interface transitions.

## Collect a response

1. Choose **New form** and select a template. For existing websites, choose **Endpoint** and use your own named fields.
2. Edit labels and keys, reorder fields and choose validation and sharing in Settings. Wait for the draft to save and select Publish.
3. Use Test for a staff-only record without automation. Share the hosted page or copy the POST URL. Real requests to a public URL are live records.
4. Open Inbox. Review fields, mark read, assign, comment, change status or move an item to trash. A manager can restore a response for 30 days. CSV and JSON exports cover the current page. Save each page separately.

Public forms do not require accounts. Submit JSON, URL-encoded HTML or text-only multipart. For an identical retry, keep the same `Idempotency-Key` for up to seven days. A changed payload with the same key conflicts. Without a key a retry can duplicate the original. A receipt confirms persistence, not notification delivery.

```js
const key = crypto.randomUUID()
const response = await fetch(endpoint, {
  method: 'POST',
  credentials: 'omit',
  headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
  body: JSON.stringify({ name: 'Example', email: 'person@example.org', message: 'Hello' })
})
const receipt = await response.json()
if (!response.ok) throw new Error(receipt.error?.message ?? 'Check the request')
```

## Verify

```sh
npx playwright install chromium
npm run verify
```

Run `npm run setup` first. The full suite uses Node.js 24 and Python 3.12+ on the `python` command. Install age v1.4.0 and age-keygen to include encrypted archive tests. Check for skipped cases in the Python summary. Use `npm run check` for just the Node tests, documentation checks, build and deployment dry run. For installed Microsoft Edge, set `BROWSER_CHANNEL=msedge` in your environment instead of installing Chromium. Browser tests use an isolated local D1 directory in your OS temporary folder, synthetic data, and port 5273. Never aim them at a real installation.

## Using this build

- Open **Account** immediately after signing in. Generate a recovery code and store it separately offline. Replacing a code invalidates the previous one. **Use a recovery code** at sign-in consumes it before attempting a reset. A successful reset revokes existing sessions and backup devices. Generate another code afterward. There is no email fallback.
- **Members** creates private bearer invitations valid for 24 hours. Anyone who has the link can attempt to join. No address verification is implied. Managers control drafts and exports, operators process responses, and viewers see live response data. Grant viewer access only to people allowed to see every submitted field in the project.
- In **Studio → Rules**, set a condition for a field and add a tag or set a status. Try a sample JSON object with **Dry run**. Publish to apply changes. **History** copies an older version into the draft for review. You can pause intake under **Share**.
- Use **Inbox** to select up to ten live responses for a status change. Refresh if a teammate edited one of them. Search covers 30 days. Exports cover one page at a time and can contain personal data.
- **Alerts** and **Safety Net** are optional. The [operations guide](../OPERATIONS.md) covers notification setup, the response mirror and encrypted installation snapshots. The snapshot tool pauses intake during capture. Its restore target is an isolated offline SQLite file.
