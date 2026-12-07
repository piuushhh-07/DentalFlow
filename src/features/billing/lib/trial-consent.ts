import { z } from "zod";

import { TRIAL_AUTHORIZATION_WINDOW, TRIAL_DURATION } from "./trial-window";

export const TRIAL_CONSENT_VERSION = "autopay-v1";

export const trialConsentSchema = z.object({
  termsVersion: z.literal(TRIAL_CONSENT_VERSION),
  accepted: z.literal(true),
  planVersionId: z.string().uuid(),
  amountMinor: z.number().int().positive(),
  currency: z.literal("INR"),
  interval: z.enum(["MONTH", "YEAR"]),
  intervalCount: z.literal(1),
  checkoutExpiresAt: z.number().int().positive(),
  firstChargeAt: z.number().int().positive(),
});

export const storedTrialConsentSchema = trialConsentSchema.extend({
  subscriptionId: z.string().uuid(),
});

export type TrialConsent = z.infer<typeof trialConsentSchema>;

export type TrialConsentPlan = {
  id: string;
  amountMinor: number;
  currency: string;
  interval: "MONTH" | "YEAR";
  intervalCount: number;
};

export function matchesTrialConsent(
  consent: TrialConsent,
  plan: TrialConsentPlan,
  now: Date,
): boolean {
  return (
    consent.planVersionId === plan.id &&
    consent.amountMinor === plan.amountMinor &&
    consent.currency === plan.currency &&
    consent.interval === plan.interval &&
    consent.intervalCount === plan.intervalCount &&
    consent.checkoutExpiresAt % 1000 === 0 &&
    consent.firstChargeAt - consent.checkoutExpiresAt === TRIAL_DURATION &&
    consent.checkoutExpiresAt > +now &&
    consent.checkoutExpiresAt - +now <= TRIAL_AUTHORIZATION_WINDOW
  );
}

export function trialAuthorizationDeadline(now: Date): number {
  return Math.floor((+now + TRIAL_AUTHORIZATION_WINDOW) / 1000) * 1000;
}

export function buildTrialConsent(
  plan: TrialConsentPlan,
  checkoutExpiresAt: number,
): TrialConsent {
  return trialConsentSchema.parse({
    termsVersion: TRIAL_CONSENT_VERSION,
    accepted: true,
    planVersionId: plan.id,
    amountMinor: plan.amountMinor,
    currency: plan.currency,
    interval: plan.interval,
    intervalCount: plan.intervalCount,
    checkoutExpiresAt,
    firstChargeAt: checkoutExpiresAt + TRIAL_DURATION,
  });
}
