import assert from "node:assert/strict";
import { z } from "zod";

const chargePayload = z.object({
  subscription: z.object({ id: z.string() }),
  payment: z.object({
    id: z.string(),
    status: z.literal("captured"),
    amount: z.number().int(),
    currency: z.string(),
  }),
});

export function matchesCapturedCharge(
  payload: unknown,
  providerSubscriptionId: string,
  receipt: { providerPaymentId: string; amountMinor: number; currency: string },
) {
  const charge = chargePayload.safeParse(payload);
  if (!charge.success) return false;
  const { subscription, payment } = charge.data;
  return (
    subscription.id === providerSubscriptionId &&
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
