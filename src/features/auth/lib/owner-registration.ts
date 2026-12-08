import { z } from "zod";

export const registrationSchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: z.string().min(12).max(72),
    confirmation: z.string().max(72),
  })
  .refine((value) => value.password === value.confirmation);

export function registrationCallback(env: Record<string, string | undefined>) {
  if (env.DENTALFLOW_OWNER_SIGNUP_ENABLED !== "true") return null;
  try {
    const url = new URL(env.NEXT_PUBLIC_SITE_URL ?? "");
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    return new URL("/auth/callback", url.origin).toString();
  } catch {
    return null;
  }
}

export const verificationEmailSchema = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((email) => email.toLowerCase());

export function verificationResendOutcome(
  error: { status?: number; code?: string } | null,
): "resend-submitted" | "rate-limited" {
  if (
    error?.status === 429 ||
    error?.code === "over_email_send_rate_limit" ||
    error?.code === "over_request_rate_limit"
  ) {
    return "rate-limited";
  }
  // Identical responses for unknown, confirmed and unconfirmed accounts.
  return "resend-submitted";
}
