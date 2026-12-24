# Email notifications for new form submissions

In a project, the owner can choose **Alerts** and connect **one provider and one fixed recipient**. Each project has its own configuration. A team alias can distribute notifications to several people. Forms keep collecting responses when email is off.

## 1. Choose a provider

| Provider | Prepare | Enter in Formnyx |
|---|---|---|
| Cloudflare Email | Onboard the sending domain, verify the recipient on Free, and create an account-scoped token with email sending permission. | Sender, recipient, account ID and token. A detected Worker email binding skips the API token. |
| Amazon SES | Verify the sender in your selected region. While in the SES sandbox, verify the recipient as well. Use a dedicated IAM access key restricted to sending. | Sender, recipient, region, access key ID and secret access key. |
| Resend | Verify your domain and create a sending-only key restricted to that domain. | Sender, recipient and Resend API key. |

External providers manage sender verification, DNS, quotas and billing. Formnyx cannot complete those checks on your behalf. Use credentials from your own provider account. Never paste a root key, a Cloudflare global API key or unrestricted credentials into the dashboard.

### Cloudflare Email

With no binding, Formnyx uses the [Cloudflare Email Sending REST API](https://developers.cloudflare.com/email-service/api/send-emails/rest-api/). If you prefer the [native Worker binding](https://developers.cloudflare.com/email-service/configuration/send-bindings/), add a restricted `send_email` binding to your own Wrangler configuration and redeploy. Replace the example addresses with your real verified addresses.

```json
{
  "send_email": [{
    "name": "EMAIL",
    "allowed_sender_addresses": ["forms@example.org"],
    "allowed_destination_addresses": ["team@example.org"]
  }]
}
```

With the binding present, the dashboard asks only for the addresses. To preconfigure that pair, set both `EMAIL_FROM` and `EMAIL_TO` as Worker secrets. Existing saved pairs remain pinned. A changed pair requires reconnecting. Use [Cloudflare’s plan limits](https://developers.cloudflare.com/email-service/platform/limits/) to check eligibility.

### Amazon SES

Use an IAM principal restricted to `ses:SendEmail` on your verified identity, limiting `ses:FromAddress` and `ses:Recipients` where appropriate. Use standard commercial SES regions. Credentials for SMTP and temporary session credentials are unsupported. Requests use the [SES v2 SendEmail API](https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_SendEmail.html) with AWS Signature Version 4. Check [SES sandbox restrictions](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html) in the same region.

### Resend

Use a [sending-only API key](https://resend.com/docs/dashboard/api-keys/introduction). The Worker calls [Send Email](https://resend.com/docs/api-reference/emails/send-email) and reuses a stable [idempotency key](https://resend.com/docs/dashboard/emails/idempotency-keys) per delivery.

## 2. Verify and enable

1. Choose **Alerts**, select the provider and enter the addresses and required credentials. Save email settings. Formnyx encrypts the configuration in D1 and displays a masked recipient.
2. Select **Send verification email**. This contacts the provider. Check the recipient inbox for an eight-character code. Enter it and select **Verify and enable**. A code expires after 15 minutes or five incorrect attempts. Wait at least 30 seconds between tests. Each new test invalidates the prior code.
3. Publish a form and submit a fictional response through its public link. Staff **Test** submissions deliberately skip alerts. Check **Recent deliveries** and the provider’s activity log.

Alerts contain a generic notification only. Respondent fields, notes, addresses and links are excluded. Formnyx stores the response before notifying the queue. A five-minute sweep recovers missed jobs.

## 3. Maintain the connection

**Accepted** means the provider took the request. Check the provider for actual mailbox delivery. Certain short rate limits are retried. **Unknown** means an outcome could not be established. Review the provider activity log before sending again. **Failed** records can be retried while their original configuration remains active.

To change providers or rotate keys, disconnect email, revoke the old credential at the provider and repeat setup. Disconnecting removes the saved secret and cancels queued alerts. An in-flight request may still arrive. A new destination receives only future submissions.
