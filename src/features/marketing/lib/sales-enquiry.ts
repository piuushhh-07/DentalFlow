import { createHmac, randomUUID } from "node:crypto";
import { z } from "zod";

const email = z.string().trim().email().max(254);
const name = z
  .string()
  .trim()
  .min(2)
  .max(100)
  .regex(/^[^\r\n]+$/);

export const salesEnquirySchema = z
  .object({
    name,
    clinic: name,
    email: email.transform((value) => value.toLowerCase()),
    purpose: z.enum(["demo", "pricing", "business"]),
    consent: z.literal(true),
    website: z.literal(""),
  })
  .strict();

export function salesEnquiryConfig(env: Record<string, string | undefined>) {
  if (env.DENTALFLOW_SALES_ENQUIRIES_ENABLED !== "true") return null;
  try {
    const site = new URL(env.NEXT_PUBLIC_SITE_URL ?? "");
    const redis = new URL(env.SALES_REDIS_REST_URL ?? "");
    const from = email.parse(env.SALES_EMAIL_FROM);
    const to = email.parse(env.SALES_EMAIL_TO);
    const redisToken = env.SALES_REDIS_REST_TOKEN;
    const secret = env.SALES_RATE_LIMIT_SECRET;
    const apiKey = env.SALES_RESEND_API_KEY;
    if (
      site.protocol !== "https:" ||
      site.href !== site.origin + "/" ||
      redis.protocol !== "https:" ||
      redis.href !== redis.origin + "/" ||
      !redis.hostname.endsWith(".upstash.io") ||
      redis.port ||
      !redisToken ||
      !secret ||
      secret.length < 32 ||
      !apiKey ||
      !/^re_[A-Za-z0-9_-]+$/.test(apiKey)
    ) {
      return null;
    }
    return { site, redis, from, to, redisToken, secret, apiKey };
  } catch {
    return null;
  }
}

type Config = NonNullable<ReturnType<typeof salesEnquiryConfig>>;
type Enquiry = z.infer<typeof salesEnquirySchema>;

// One atomic, shared hourly quota: no per-instance memory or spoofable IP.
const quotaScript = [
  "local g = tonumber(redis.call('GET', KEYS[1]) or '0')",
  "local e = tonumber(redis.call('GET', KEYS[2]) or '0')",
  "if g >= 20 or e >= 2 then return 0 end",
  "if redis.call('INCR', KEYS[1]) == 1 then",
  "redis.call('EXPIRE', KEYS[1], 3600) end",
  "if redis.call('INCR', KEYS[2]) == 1 then",
  "redis.call('EXPIRE', KEYS[2], 3600) end",
  "return 1",
].join("\n");

export async function deliverSalesEnquiry(
  config: Config,
  enquiry: Enquiry,
  request: typeof fetch = fetch,
): Promise<"accepted" | "limited" | "unavailable" | "uncertain"> {
  const digest = createHmac("sha256", config.secret)
    .update(enquiry.email)
    .digest("hex");
  try {
    const quota = await request(config.redis.origin, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers: {
        Authorization: "Bearer " + config.redisToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        "EVAL",
        quotaScript,
        2,
        "dentalflow:sales:global",
        "dentalflow:sales:email:" + digest,
      ]),
    });
    if (!quota.ok) return "unavailable";
    const result = z
      .object({ result: z.union([z.literal(0), z.literal(1)]) })
      .safeParse(await quota.json());
    if (!result.success) return "unavailable";
    if (result.data.result === 0) return "limited";
  } catch {
    return "unavailable";
  }

  try {
    const response = await request("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers: {
        Authorization: "Bearer " + config.apiKey,
        "Content-Type": "application/json",
        "Idempotency-Key": "dentalflow-sales-" + randomUUID(),
      },
      body: JSON.stringify({
        from: "DentalFlow <" + config.from + ">",
        to: [config.to],
        subject: "DentalFlow sales enquiry",
        text: [
          "Contact: " + enquiry.name,
          "Clinic: " + enquiry.clinic,
          "Business email: " + enquiry.email,
          "Purpose: " + enquiry.purpose,
          "Contact consent: granted",
        ].join("\n"),
      }),
    });
    if (!response.ok) {
      return [400, 401, 403, 422, 429].includes(response.status)
        ? "unavailable"
        : "uncertain";
    }
    const result = z
      .object({ id: z.string().uuid() })
      .safeParse(await response.json());
    return result.success ? "accepted" : "uncertain";
  } catch {
    return "uncertain";
  }
}
