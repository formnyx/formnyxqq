# Help people discover Formnyx

Start with a developer who has a working HTML form and wants control of the response database. The first useful result is a fictional submission visible in the inbox. Track that outcome during usability sessions alongside discovery measures such as repository visits and clones.

## Repository settings

The following values are prepared for the repository owner. These settings are separate from the files published in Git.

- **Description** — Open-source form builder and HTML form backend for Cloudflare Workers. Self-host a shared inbox in D1 with Amazon SES, Cloudflare Email or Resend alerts.
- **Topics** — `form-builder`, `form-backend`, `html-forms`, `contact-form`, `self-hosted`, `cloudflare-workers`, `cloudflare-d1`, `email-notifications`, `amazon-ses`, `resend`, `react`, `typescript`.
- **Social preview** — [1280 × 640 PNG](../site/assets/social.png). Upload under Settings → General → Social preview. Check it on both light and dark link previews.
- **Website** — Use the [public project site](deploy.md#public-project-site) only once it is hosted at its permanent origin. Keep the test installation and customer forms out of the About link.

GitHub’s guides explain how [topics](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/classifying-your-repository-with-topics) aid discovery, how to [customize the link preview](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/customizing-your-repositorys-social-media-preview), and why a [focused README](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes) should lead to more detailed guides.

## Launch and measurement

1. Publish the site, check the canonical URL and social image, and submit the sitemap in the verified search property. Follow [Google’s SEO Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide) for clear titles, descriptive links and helpful content. Recheck the comparison against original pricing pages before each release.
2. Publish one short walkthrough using the real interface and fictional data. Show the HTML change, the receipt, then the inbox. Link to the [migration guide](compare.md#migrate-an-html-form-from-formspree). Answer questions in relevant communities where self-promotion is allowed and disclose your role. The [Open Source Guides](https://opensource.guide/finding-users/) cover finding early users.
3. Record a baseline and compare equal seven-day windows. Use [GitHub traffic](https://docs.github.com/en/repositories/viewing-activity-and-data-for-your-repository/viewing-traffic-to-a-repository) for visitors, clones and referring sites. Use Search Console for impressions, clicks and queries. Clones, stars and clicks cannot establish successful installs.
4. Ask volunteers to try a clean install with a fictional response. Record whether they reached Inbox, where setup stalled and the time to the first visible response. Change one step at a time and repeat. Do not add tracking to installations or customer forms.

## Share copy

> Already have an HTML form? Point it at Formnyx and collect responses in your own Cloudflare D1 database. The open-source preview includes a form builder, shared inbox and optional email alerts. No monthly Formnyx submission cap. Cloudflare and provider limits apply.

[Project link](https://github.com/formnyx/formnyx) · [Screenshots](../site/assets) · [Test results](../verification/evidence.md)
