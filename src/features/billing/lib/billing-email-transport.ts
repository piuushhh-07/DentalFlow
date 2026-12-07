import { z } from "zod";

type Message = { email: string; subject: string; text: string };
type Outcome =
  | { kind: "accepted"; providerMessageId: string }
  | { kind: "retryable-rejection" }
  | { kind: "permanent-rejection" }
  | { kind: "uncertain" }
  | { kind: "skip" };

const emailSchema = z.string().email().max(254);

export function createBillingEmailTransport(
  env: Record<string, string | undefined>,
  request: typeof fetch = fetch,
) {
  const apiKey = env.BILLING_RESEND_API_KEY;
  const from = emailSchema.safeParse(env.BILLING_EMAIL_FROM);
  const recipient = emailSchema.safeParse(env.BILLING_EMAIL_STAGING_RECIPIENT);
  if (
    !apiKey ||
    !/^re_[A-Za-z0-9_-]+$/.test(apiKey) ||
    !from.success ||
    !recipient.success
  ) {
    throw new Error("Billing email transport is not configured.");
  }

  return async (
    message: Message,
    key: string,
    signal: AbortSignal,
  ): Promise<Outcome> => {
    // Never redirect another owner's message to the test inbox.
    if (message.email !== recipient.data) return { kind: "skip" };
    if (!/^dentalflow-billing-[a-f0-9-]{36}$/.test(key)) {
      return { kind: "permanent-rejection" };
    }
    if (signal.aborted) return { kind: "retryable-rejection" };

    try {
      const response = await request("https://api.resend.com/emails", {
        method: "POST",
        redirect: "error",
        signal,
        headers: {
          Authorization: "Bearer " + apiKey,
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify({
          from: "DentalFlow <" + from.data + ">",
          to: [recipient.data],
          subject: message.subject,
          text: message.text,
        }),
      });
      if (response.ok) {
        const body: unknown = await response.json();
        const parsed = z.object({ id: z.string().uuid() }).safeParse(body);
        return parsed.success
          ? { kind: "accepted", providerMessageId: parsed.data.id }
          : { kind: "uncertain" };
      }
      // Only explicit rate-limit rejection permits another attempt.
      if (response.status === 429) return { kind: "retryable-rejection" };
      if ([400, 401, 403, 422].includes(response.status)) {
        return { kind: "permanent-rejection" };
      }
      // Conflicts, unknown statuses and server errors may hide acceptance.
      return { kind: "uncertain" };
    } catch {
      return { kind: "uncertain" };
    }
  };
}
