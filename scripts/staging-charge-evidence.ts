import assert from "node:assert/strict";
import { z } from "zod";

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

const chargePayload = z.object({
  subscription: z.object({ id: z.string().min(1), planId: z.string().min(1) }),
  payment: z.object({
    id: z.string(),
    status: z.literal("captured"),
    amount: z.number().int(),
    currency: z.string(),
  }),
});

export function matchesCapturedCharge(
  payload: unknown,
  expected: { id: string; planId: string },
  receipt: { providerPaymentId: string; amountMinor: number; currency: string },
) {
  const charge = chargePayload.safeParse(payload);
  if (!charge.success) return false;
  const { subscription, payment } = charge.data;
  return (
    subscription.id === expected.id &&
    subscription.planId === expected.planId &&
    payment.id === receipt.providerPaymentId &&
    payment.amount === receipt.amountMinor &&
    payment.currency === receipt.currency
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
