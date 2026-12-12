import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { DENTALFLOW_COMMERCIAL_PLANS } from "./billing-commercial-plans";
import { isStagingBillingTarget } from "./staging-webhook-target";
import { matchesTrialConsent, storedTrialConsentSchema } from "./trial-consent";
import { isTrialAuthorizationTime } from "./trial-window";

const authenticatedMandate = z.object({
  id: z.string(),
  status: z.literal("authenticated"),
  plan_id: z.string(),
  quantity: z.literal(1),
  paid_count: z.literal(0),
  start_at: z.number().int(),
  expire_by: z.number().int(),
  charge_at: z.number().int().nullish(),
  has_scheduled_changes: z.literal(false),
  notes: z.object({
    local_subscription_id: z.string(),
    clinic_id: z.string(),
    plan_code: z.string(),
    plan_version: z.string(),
  }),
});

type Database = Pick<
  Prisma.TransactionClient,
  "clinicSubscription" | "billingTrialClaim"
>;

// Razorpay Test Mode can authenticate future-start mandates without an event.
// Use the time we actually observed the mandate, never a browser timestamp.
// Do not synthesize a webhook, advance its watermark, or record a payment.
export async function confirmStagingTrial(
  db: Database,
  clinicId: string,
  ownerId: string,
  lookup: (id: string) => Promise<unknown>,
) {
  if (
    process.env.DENTALFLOW_AUTOPAY_TRIALS_ENABLED !== "true" ||
    !isStagingBillingTarget(process.env)
  )
    return false;

  const clinic = {
    memberships: {
      some: {
        userId: ownerId,
        role: "OWNER" as const,
        active: true,
        revokedAt: null,
      },
    },
  };
  const reservation = await db.clinicSubscription.findFirst({
    where: { clinicId, clinic },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: { planVersion: true },
  });
  if (
    !reservation ||
    reservation.status !== "CHECKOUT_PENDING" ||
    reservation.trialStartedAt ||
    reservation.cancelAtPeriodEnd ||
    reservation.lastProviderEventCreatedAt ||
    !reservation.providerSubscriptionId ||
    !reservation.checkoutExpiresAt ||
    !reservation.trialEndsAt ||
    !isTrialAuthorizationTime(reservation, new Date())
  )
    return false;

  const claim = await db.billingTrialClaim.findUnique({
    where: { ownerId, clinicId },
    select: { consent: true },
  });
  const consent = storedTrialConsentSchema.safeParse(claim?.consent);
  const plan = reservation.planVersion;
  if (
    !consent.success ||
    consent.data.subscriptionId !== reservation.id ||
    !matchesTrialConsent(consent.data, plan, new Date()) ||
    consent.data.checkoutExpiresAt !== +reservation.checkoutExpiresAt ||
    consent.data.firstChargeAt !== +reservation.trialEndsAt ||
    !plan.providerPlanId ||
    !DENTALFLOW_COMMERCIAL_PLANS.some(
      (item) =>
        item.code === plan.code &&
        item.amountMinor === plan.amountMinor &&
        item.interval === plan.interval &&
        item.intervalCount === plan.intervalCount,
    )
  )
    return false;

  const parsed = authenticatedMandate.safeParse(
    await lookup(reservation.providerSubscriptionId),
  );
  if (!parsed.success) return false;
  const remote = parsed.data;
  const observedAt = new Date();
  if (
    remote.id !== reservation.providerSubscriptionId ||
    remote.plan_id !== plan.providerPlanId ||
    remote.notes.clinic_id !== clinicId ||
    remote.notes.local_subscription_id !== reservation.id ||
    remote.notes.plan_code !== plan.code ||
    remote.notes.plan_version !== String(plan.version) ||
    remote.start_at * 1000 !== consent.data.firstChargeAt ||
    remote.expire_by * 1000 !== consent.data.checkoutExpiresAt ||
    (remote.charge_at != null && remote.charge_at !== remote.start_at) ||
    !isTrialAuthorizationTime(reservation, observedAt) ||
    !matchesTrialConsent(consent.data, plan, observedAt)
  )
    return false;

  // Recheck access and the exact unchanged reservation after the network call.
  const result = await db.clinicSubscription.updateMany({
    where: {
      id: reservation.id,
      clinicId,
      clinic,
      updatedAt: reservation.updatedAt,
      status: "CHECKOUT_PENDING",
      trialStartedAt: null,
      providerSubscriptionId: remote.id,
      planVersionId: plan.id,
      providerCheckoutAttemptedAt: reservation.providerCheckoutAttemptedAt,
      checkoutExpiresAt: reservation.checkoutExpiresAt,
      trialEndsAt: reservation.trialEndsAt,
      cancelAtPeriodEnd: false,
      lastProviderEventCreatedAt: null,
      payments: { none: {} },
    },
    data: { status: "TRIALING", trialStartedAt: observedAt },
  });
  return result.count === 1;
}
