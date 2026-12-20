import assert from "node:assert/strict";
import { z } from "zod";
import { DENTALFLOW_COMMERCIAL_PLANS } from "../src/features/billing/lib/billing-commercial-plans";
import {
  TRIAL_DURATION,
  isTrialAuthorizationTime,
} from "../src/features/billing/lib/trial-window";
import { compareProviderPayment } from "../src/features/platform-admin/lib/provider-payment-check";

export function verifyTrialCancellation(
  expected: {
    providerId: string;
    planId: string;
    trialStartedAt: Date;
    firstChargeAt: number;
  },
  local: {
    status: string;
    providerSubscriptionId: string | null;
    cancelledAt: Date | null;
    cancelAtPeriodEnd: boolean;
  },
  remote: unknown,
) {
  assert.equal(local.providerSubscriptionId, expected.providerId);
  assert.equal(local.status, "CANCELLED");
  assert.equal(local.cancelAtPeriodEnd, false);
  assert.ok(local.cancelledAt && local.cancelledAt >= expected.trialStartedAt);
  assert.ok(+local.cancelledAt < expected.firstChargeAt);
  assert.ok(
    z
      .object({
        id: z.literal(expected.providerId),
        plan_id: z.literal(expected.planId),
        status: z.literal("cancelled"),
        paid_count: z.literal(0),
      })
      .safeParse(remote).success,
    "Provider cancellation does not match the unpaid trial",
  );
}

type ProcessedEvent = {
  eventType: string;
  status: string;
  attemptCount: number;
  eventCreatedAt: Date;
  receivedAt: Date;
  processedAt: Date | null;
  processingStartedAt: Date | null;
  payload: unknown;
};

function verifyProcessedEvent(event: ProcessedEvent, eventType: string) {
  assert.equal(event.eventType, eventType);
  assert.equal(event.status, "PROCESSED");
  assert.ok(Number.isSafeInteger(event.attemptCount) && event.attemptCount > 0);
  assert.equal(event.processingStartedAt, null);
  assert.ok(event.processedAt && event.processedAt >= event.receivedAt);
  assert.ok(event.processedAt >= event.eventCreatedAt);
}

type ScheduledTrial = {
  status: string;
  providerSubscriptionId: string | null;
  providerCheckoutAttemptedAt: Date | null;
  checkoutExpiresAt: Date | null;
  trialStartedAt: Date | null;
  trialEndsAt: Date | null;
};

export function verifyTrialSchedule(
  local: ScheduledTrial,
  consent: { checkoutExpiresAt: number; firstChargeAt: number },
) {
  assert.equal(local.checkoutExpiresAt?.getTime(), consent.checkoutExpiresAt);
  assert.equal(local.trialEndsAt?.getTime(), consent.firstChargeAt);
  assert.equal(
    consent.firstChargeAt - consent.checkoutExpiresAt,
    TRIAL_DURATION,
  );
  assert.ok(
    local.trialStartedAt &&
      isTrialAuthorizationTime(local, local.trialStartedAt),
    "Trial activation is outside the reviewed checkout window",
  );
}

export function verifyProcessedAuthorization(
  events: readonly ProcessedEvent[],
  local: ScheduledTrial,
  planId: string,
) {
  assert.equal(events.length, 1, "Expected one processed authorization event");
  const event = events[0];
  verifyProcessedEvent(event, "subscription.authenticated");
  assert.ok(
    isTrialAuthorizationTime(local, event.eventCreatedAt),
    "Authorization event is outside the reviewed checkout window",
  );
  assert.ok(
    z
      .object({
        eventType: z.literal("subscription.authenticated"),
        subscription: z.object({
          id: z.literal(local.providerSubscriptionId),
          planId: z.literal(planId),
          status: z.literal("authenticated"),
        }),
      })
      .safeParse(event.payload).success,
    "Authorization event does not match the reviewed mandate",
  );
}

export function verifyProcessedCancellation(
  events: readonly ProcessedEvent[],
  expected: {
    providerId: string;
    planId: string;
    trialStartedAt: Date;
    firstChargeAt: number;
  },
) {
  assert.equal(events.length, 1, "Expected one processed cancellation event");
  const event = events[0];
  verifyProcessedEvent(event, "subscription.cancelled");
  assert.ok(+event.eventCreatedAt >= +expected.trialStartedAt);
  assert.ok(+event.eventCreatedAt < expected.firstChargeAt);
  assert.ok(
    z
      .object({
        eventType: z.literal("subscription.cancelled"),
        subscription: z.object({
          id: z.literal(expected.providerId),
          planId: z.literal(expected.planId),
          status: z.literal("cancelled"),
        }),
      })
      .safeParse(event.payload).success,
    "Processed cancellation does not match the unpaid trial",
  );
}

const chargePayload = z.object({
  subscription: z.object({ id: z.string().min(1), planId: z.string().min(1) }),
  payment: z.object({
    id: z.string(),
    status: z.literal("captured"),
    amount: z.number().int(),
    currency: z.string(),
    invoiceId: z.string().nullable(),
  }),
});

type ChargeReceipt = {
  providerPaymentId: string;
  providerInvoiceId: string | null;
  amountMinor: number;
  currency: string;
};

export function matchesCapturedCharge(
  payload: unknown,
  expected: { id: string; planId: string },
  receipt: ChargeReceipt,
) {
  const charge = chargePayload.safeParse(payload);
  if (!charge.success) return false;
  const { subscription, payment } = charge.data;
  return (
    subscription.id === expected.id &&
    subscription.planId === expected.planId &&
    payment.id === receipt.providerPaymentId &&
    payment.amount === receipt.amountMinor &&
    payment.currency === receipt.currency &&
    payment.invoiceId === receipt.providerInvoiceId
  );
}

export function verifyProcessedCharge(
  events: readonly ProcessedEvent[],
  expected: { id: string; planId: string },
  receipt: ChargeReceipt,
  expectedStart: number,
) {
  assert.equal(
    events.length,
    1,
    "Expected one matching processed charge webhook",
  );
  const event = events[0];
  verifyProcessedEvent(event, "subscription.charged");
  assert.ok(
    +event.eventCreatedAt >= expectedStart,
    "Charge event precedes the scheduled period",
  );
  assert.ok(
    z
      .object({ eventType: z.literal("subscription.charged") })
      .safeParse(event.payload).success &&
      matchesCapturedCharge(event.payload, expected, receipt),
    "Processed charge does not match the provider receipt",
  );
  return verifyChargePeriod(event.payload, expectedStart);
}

// Reuse the same provider comparison as the operator reconciliation report.
export function verifyProviderCapturedCharge(
  receipt: ChargeReceipt,
  remote: unknown,
) {
  assert.equal(
    compareProviderPayment(receipt, remote),
    "matched",
    "Provider capture or invoice does not match the unrefunded receipt",
  );
}

const chargePeriod = z.object({
  subscription: z.object({
    currentStart: z.iso.datetime(),
    currentEnd: z.iso.datetime(),
  }),
});

export function verifyChargePeriod(payload: unknown, expectedStart: number) {
  const parsed = chargePeriod.safeParse(payload);
  assert.ok(parsed.success, "Charge webhook has no valid billing period");
  const start = Date.parse(parsed.data.subscription.currentStart);
  const end = Date.parse(parsed.data.subscription.currentEnd);
  assert.equal(
    start,
    expectedStart,
    "Charge period must begin at the scheduled boundary",
  );
  assert.ok(end > start, "Charge period must end after it starts");
  return { start, end };
}

export function verifyActiveAutoPayEvidence(
  local: { status: string; currentPeriodEnd: Date | null },
  remote: unknown,
  expected: { clinicId: string; subscriptionId: string },
  now = Date.now(),
) {
  assert.equal(local.status, "ACTIVE");
  assert.ok(
    local.currentPeriodEnd && +local.currentPeriodEnd > now,
    "The captured period does not currently grant access",
  );
  const parsed = z
    .object({
      status: z.literal("active"),
      notes: z.object({
        clinic_id: z.literal(expected.clinicId),
        local_subscription_id: z.literal(expected.subscriptionId),
      }),
    })
    .safeParse(remote);
  assert.ok(parsed.success, "Provider mandate is not active for this clinic");
}

export function selectEvidencePlan(expectedCode: string, actualCode: string) {
  const plan = DENTALFLOW_COMMERCIAL_PLANS.find(
    (entry) => entry.code === expectedCode,
  );
  assert.ok(plan, "Unknown commercial evidence plan");
  assert.equal(actualCode, expectedCode, "Wrong plan for this evidence run");
  return plan;
}

export function verifyEvidenceCaptureCount(
  phase: "cancellation" | "first" | "renewal",
  paymentIds: readonly string[],
  remotePaidCount: unknown,
) {
  assert.equal(remotePaidCount, paymentIds.length);
  assert.equal(new Set(paymentIds).size, paymentIds.length);
  if (phase === "cancellation") assert.equal(paymentIds.length, 0);
  else if (phase === "first") assert.equal(paymentIds.length, 1);
  else assert.ok(paymentIds.length >= 2, "Distinct renewal capture required");
}
