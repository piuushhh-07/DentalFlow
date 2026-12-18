import { z } from "zod";

import { newPasswordSchema } from "./password-policy";
import { commercialPoliciesPublished } from "@/features/marketing/lib/legal-policies";

export const registrationSchema = newPasswordSchema.safeExtend({
  email: z.string().trim().email().max(254),
});

export function registrationCallback(env: Record<string, string | undefined>) {
  if (env.DENTALFLOW_OWNER_SIGNUP_ENABLED !== "true") return null;
  if (env.VERCEL_ENV === "production" && !commercialPoliciesPublished()) {
    return null;
  }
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
): "resend-submitted" | "resend-rate-limited" {
  if (
    error?.status === 429 ||
    error?.code === "over_email_send_rate_limit" ||
    error?.code === "over_request_rate_limit"
  ) {
    return "resend-rate-limited";
  }
  // Identical responses for unknown, confirmed and unconfirmed accounts.
  return "resend-submitted";
}
