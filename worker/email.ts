import { AwsClient } from "aws4fetch";
import { z } from "zod";
import { regions } from "../shared/email.ts";
import type { Outcome } from "./provider.ts";

export const mailbox = z.email().max(254);
const address = { from: mailbox, to: mailbox };
const token = z
  .string()
  .min(16)
  .max(256)
  .regex(/^[A-Za-z0-9._-]+$/);
export const emailConfig = z.discriminatedUnion("provider", [
  z.object({ provider: z.literal("native"), ...address }).strict(),
  z
    .object({
      provider: z.literal("cloudflare"),
      ...address,
      accountId: z.string().regex(/^[a-f0-9]{32}$/),
      token,
    })
    .strict(),
  z
    .object({
      provider: z.literal("resend"),
      ...address,
      token: token.startsWith("re_"),
    })
    .strict(),
  z
    .object({
      provider: z.literal("ses"),
      ...address,
      region: z.enum(regions),
      accessKeyId: z.string().regex(/^AKIA[A-Z0-9]{16}$/),
      secretAccessKey: z.string().regex(/^[A-Za-z0-9+/=]{40}$/),
    })
    .strict(),
]);
export type EmailConfig = z.infer<typeof emailConfig>;
export function configured(env: Env) {
  return (
    !!env.EMAIL &&
    mailbox.safeParse(env.EMAIL_FROM).success &&
    mailbox.safeParse(env.EMAIL_TO).success
  );
}
export function nativeAllowed(env: Env, c: EmailConfig) {
  return (
    !!env.EMAIL &&
    (!env.EMAIL_FROM || env.EMAIL_FROM === c.from) &&
    (!env.EMAIL_TO || env.EMAIL_TO === c.to)
  );
}
export function decodeEmail(env: Env, plain: string): EmailConfig {
  const c = JSON.parse(plain);
  // Existing installations pinned the sender and recipient as an encrypted pair.
  if (Array.isArray(c)) {
    if (
      !configured(env) ||
      plain !== JSON.stringify([env.EMAIL_FROM, env.EMAIL_TO])
    )
      throw Error("Configuration changed");
    return { provider: "native", from: env.EMAIL_FROM!, to: env.EMAIL_TO! };
  }
  return emailConfig.parse(c);
}
const nonempty = (s: unknown) => typeof s === "string" && s.trim().length > 0;
function result(r: Response): Outcome {
  if (r.status === 429 && Number(r.headers.get("retry-after") || 0) <= 60)
    return "limited";
  return r.status >= 300 && r.status < 500 && ![408, 409].includes(r.status)
    ? "failed"
    : "unknown";
}

export async function sendEmail(
  env: Env,
  c: EmailConfig,
  text: string,
  test: boolean,
  deliveryId: string,
): Promise<Outcome> {
  const { from, to } = c;
  const subject = test
    ? "Verify your Formnyx email alerts"
    : "New Formnyx response";
  // The body is application text only. Never render fields, names, addresses or links from forms.
  const html =
    "<p>" +
    text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;") +
    "</p>";
  if (c.provider === "native") {
    if (!nativeAllowed(env, c)) return "failed";
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const response = await Promise.race([
        env.EMAIL!.send({ from, to, subject, text, html }),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), 8000);
        }),
      ]);
      return nonempty(response?.messageId) ? "accepted" : "unknown";
    } catch (e) {
      const code = (e as { code?: string })?.code || "";
      return /^E_(SENDER_|RECIPIENT_|FIELD_|EMAIL_SENDING_NOT_READY)/.test(code)
        ? "failed"
        : "unknown";
    } finally {
      clearTimeout(timer);
    }
  }
  const init: RequestInit = {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
  };
  const headers = new Headers({ "Content-Type": "application/json" });
  if (c.provider === "ses") {
    const client = new AwsClient({
      accessKeyId: c.accessKeyId,
      secretAccessKey: c.secretAccessKey,
      region: c.region,
      service: "ses",
      retries: 0,
    });
    const part = (Data: string) => ({ Data, Charset: "UTF-8" });
    const body = JSON.stringify({
      FromEmailAddress: from,
      Destination: { ToAddresses: [to] },
      Content: {
        Simple: {
          Subject: part(subject),
          Body: { Text: part(text), Html: part(html) },
        },
      },
    });
    // Sign once. The durable queue owns retries, including ambiguous network outcomes.
    const request = await client.sign(
      `https://email.${c.region}.amazonaws.com/v2/email/outbound-emails`,
      { ...init, headers, body },
    );
    const r = await fetch(request, { redirect: "manual", signal: init.signal });
    if (!r.ok) return result(r);
    const data = (await r.json()) as { MessageId?: unknown };
    return nonempty(data?.MessageId) ? "accepted" : "unknown";
  }
  headers.set("Authorization", "Bearer " + c.token);
  if (c.provider === "resend") {
    headers.set("Idempotency-Key", "formnyx/" + deliveryId);
    const r = await fetch("https://api.resend.com/emails", {
      ...init,
      headers,
      body: JSON.stringify({ from, to: [to], subject, text, html }),
    });
    if (!r.ok) return result(r);
    const data = (await r.json()) as { id?: unknown };
    return nonempty(data?.id) ? "accepted" : "unknown";
  }
  const r = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${c.accountId}/email/sending/send`,
    {
      ...init,
      headers,
      body: JSON.stringify({ from, to, subject, text, html }),
    },
  );
  if (!r.ok) return result(r);
  const data = (await r.json()) as {
    success?: boolean;
    result?: {
      message_id?: string;
      permanent_bounces?: string[];
      suppressed_recipients?: string[];
      delivered?: string[];
      queued?: string[];
    };
  };
  const info = data?.result;
  if (
    info?.permanent_bounces?.length ||
    info?.suppressed_recipients?.length ||
    data?.success === false
  )
    return "failed";
  if (!data?.success || !nonempty(info?.message_id)) return "unknown";
  return [...(info?.delivered ?? []), ...(info?.queued ?? [])].some(
    (x) => x.toLowerCase() === to.toLowerCase(),
  )
    ? "accepted"
    : "unknown";
}
