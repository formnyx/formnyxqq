# Formnyx vs Formspree, Web3Forms and Formspark

Already have a working HTML form? All four products give you an endpoint. The main decision is who runs it. With Formnyx, you deploy the software into your Cloudflare account, operate the service and keep the responses in your D1 database. A hosted provider operates the backend for you.

## What the free option includes

Reviewed 23 December 2026. Allowances and plan features can change. The links below go to each provider’s own documentation.

| Product | Starting submissions | Good fit when |
| --- | --- | --- |
| [Formnyx](../README.md) | No monthly submission quota in Formnyx | You want an MIT licensed form builder, an HTML endpoint and a shared inbox in your own Cloudflare account. You can manage the deployment, access and backups. |
| [Formspree](https://help.formspree.io/articles/account-management/account-limits) | 50 per month on Free | You want a managed service with unlimited forms and projects. The free dashboard shows the most recent 30 days and supports two linked email addresses. |
| [Web3Forms](https://web3forms.com/pricing) | 250 per month on Free | You want managed email delivery, free hCaptcha integration or custom redirects on an existing website. |
| [Formspark](https://formspark.io/pricing) | 250 starter submissions for the first workspace | You prefer a managed service with one-time submission bundles that do not expire. |

### Is Formnyx unlimited?

There is no monthly counter or per-submission license fee in Formnyx. The deployed service has real limits. The default [rate limiter](../wrangler.jsonc) is configured for 60 public form requests per minute per IP and form, including requests to open a form. It is an abuse control, not a throughput guarantee. [Workers](https://developers.cloudflare.com/workers/platform/limits/), [D1](https://developers.cloudflare.com/d1/platform/limits/), [Queues](https://developers.cloudflare.com/queues/platform/limits/) and your email provider have separate limits and pricing. A submission can use several operations. Never equate a daily Worker request allowance with that many submissions.

### Which trade-offs should I check?

- **Maintenance.** With Formnyx you own upgrades, secret custody, backups and incident response. Review [operations](../OPERATIONS.md).
- **Email.** Connect one provider and one verified recipient per project. The alert tells you a response arrived. Read its contents after signing in. See [email setup](email.md).
- **Compatibility.** This preview supports text inputs. If you depend on file uploads, custom email bodies, payment flows, autoresponders or automatic imports of provider history, keep those workflows on the existing service.
- **Release stage.** The current build is for evaluation with synthetic data. See the [verification record](../verification/evidence.md) and [remaining checks](../todo.md).

## Migrate an HTML form from Formspree

1. Keep the original endpoint and export history through your current provider. Use a test copy of the page. Deploy a [fresh Formnyx installation](deploy.md).
2. Choose **New form → Endpoint** for existing HTML and publish. Copy the **POST endpoint** from **Share**. For a hosted form, choose a template instead.
3. Replace only the action URL on the test page. Set the method to POST and ensure every field has a name. Remove provider-specific hidden controls and scripts. Formnyx will not interpret another provider’s redirect, subject or spam settings.

```html
<form action="https://forms.example.org/f/YOUR_PUBLIC_ID" method="post">
  <label>Email <input type="email" name="email" required></label>
  <label>Message <textarea name="message" required></textarea></label>
  <button type="submit">Contact us</button>
</form>
```

4. Submit fictional data to the public test endpoint. Check that the receipt and the inbox entry agree. Then test required fields, error handling and the mobile layout. If you use JavaScript, follow the [JSON and retry example](usage.md) and check allowed origins.
5. If you use alerts, verify the mailbox before testing a new public submission. The dashboard’s **Test** tab deliberately skips notifications.
6. After release approval, switch the website action, monitor receipts and keep the original endpoint available for rollback. Do not send the same response to both services. Historical responses remain at the old provider unless separately exported.

[Deploy guide](deploy.md) · [Source code](https://github.com/formnyx/formnyx)
