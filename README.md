# Formnyx

**An open-source form builder and HTML form backend for Cloudflare Workers.** Connect the form you already have or publish a hosted one. Responses go to a shared inbox in your own D1 database.

**No monthly Formnyx submission cap.** No per-response license fee. [Cloudflare usage limits, rate limits and email quotas apply](docs/compare.md#is-formnyx-unlimited).

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/formnyx/formnyx)

**No keys to generate.** Confirm the Cloudflare resources, then open your deployed site. It shows you where to copy a one-time owner code from your Cloudflare dashboard.

[Setup guide](docs/deploy.md) · [Try locally](#run-locally) · [Compare alternatives](docs/compare.md) · [Connect email](docs/email.md) · [Roadmap](todo.md)

> **Preview release** · Start with synthetic data. Review [tested behavior](verification/evidence.md) and [open release checks](todo.md) before using real customer information.

![Formnyx Studio showing a contact form preview, share links and the HTML POST endpoint](site/assets/studio.png)

## Is Formnyx a good fit?

Choose Formnyx if you want to keep your own website, run the backend on Cloudflare and manage responses with your team. Choose a managed service if you prefer someone else to run updates, backups and infrastructure.

| Product | Free starting allowance | Where it runs |
| --- | --- | --- |
| **Formnyx** | **No monthly quota in the app** · [usage limits](docs/compare.md#is-formnyx-unlimited) | Your Cloudflare account |
| [Formspree](https://help.formspree.io/articles/account-management/account-limits) | 50 submissions per month | Managed |
| [Web3Forms](https://web3forms.com/pricing) | 250 submissions per month | Managed |
| [Formspark](https://formspark.io/pricing) | 250 starter submissions, once | Managed |

Checked 23 December 2026. Provider plans can change. [Compare features and migrate an HTML form from Formspree →](docs/compare.md)

## What you can do

- Build from a template, preview desktop and mobile layouts, publish a version and restore an earlier draft.
- Use a hosted page, iframe, HTML POST or JSON API. Retry the same submission with its original idempotency key.
- Share an inbox with your team. Assign responses, add private notes, apply rules, filter tags and export CSV or JSON.
- Get alerts through Amazon SES, Cloudflare Email or Resend. Verify a mailbox and track delivery for each project.
- Recover deleted responses, keep an optional offline mirror and verify an encrypted installation snapshot.

## Connect your first website

Create an **Endpoint** in the dashboard, publish it and replace the example URL below with the POST endpoint from **Share**.

```html
<form action="https://forms.example.org/f/YOUR_PUBLIC_ID" method="post">
  <label>Your email <input name="email" type="email" required></label>
  <label>Message <textarea name="message" required></textarea></label>
  <button type="submit">Send message</button>
</form>
```

Submit a fictional response and open **Inbox**. Press **Ctrl K** or **⌘ K** to jump to a workspace page or recent form. To receive notifications, choose **Alerts**, select a provider, save the sender and recipient, then confirm the code sent to the recipient.

![Project email setup for Cloudflare Email, Amazon SES and Resend](site/assets/alerts.png)

## Run locally

For a quick demo, open [site/index.html](site/index.html) in a browser after cloning. Its sample submission stays on your device.

For the full app, use Node.js 24, npm and Git. Python 3.12+ is optional for offline tools.

```sh
git clone https://github.com/formnyx/formnyx.git
cd formnyx
npm ci
npm run setup
npm run dev
```

Open [127.0.0.1:5173](http://127.0.0.1:5173) and use the bootstrap value from the ignored `.dev.vars` file. Keep this origin stable after claiming. Use separate keys for every installation. Follow the [local testing guide](docs/usage.md#verify).

## Repository map

| Path | Purpose |
|---|---|
| [src](src) | React and Astryx dashboard, form studio and team inbox |
| [worker](worker) | Hono routes, D1 operations, email providers and queue consumers |
| [shared](shared) | Form validation, rules and provider definitions |
| [migrations](migrations) | Ordered D1 schema changes |
| [public](public) | Hosted form client and static security headers |
| [site](site) | Standalone project site and public screenshots |
| [tools](tools) | Optional Python mirror and recovery utilities |
| [tests](tests) · [scripts](scripts) | Browser tests, provider simulations and local setup |

## Guides and support

[Operations and backups](OPERATIONS.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)

Found a setup problem? [Open an issue](https://github.com/formnyx/formnyx/issues) with a fictional example. Keep personal data and credentials private.

If Formnyx helps your team, star the repository to find it again or [share the project](docs/discovery.md#share-copy) with someone building a form. [Download the social preview](site/assets/social.png).
