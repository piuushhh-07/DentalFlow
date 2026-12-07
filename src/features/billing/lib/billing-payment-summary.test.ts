import assert from "node:assert/strict";
import test from "node:test";
import { billingPaymentSummary } from "./billing-payment-summary";
import { TRIAL_DURATION } from "./trial-window";

const now = new Date("2026-12-07T10:00:00Z");
const deadline = new Date(+now + 600000);
const end = new Date(+deadline + TRIAL_DURATION);
const base = {
  status: "TRIALING",
  providerSubscriptionId: "sub_fixture",
  checkoutExpiresAt: deadline,
  providerCheckoutAttemptedAt: now,
  trialStartedAt: now,
  trialEndsAt: end,
  currentPeriodEnd: null,
  graceUntil: null,
  cancelAtPeriodEnd: false,
  pendingPlanVersion: null,
  planVersion: { amountMinor: 49900, currency: "INR" },
  payments: [],
};

test("only a verified and unexpired provider trial quotes a first charge", () => {
  const summary = billingPaymentSummary(base, now);
  assert.equal(summary.amountMinor, 49900);
  assert.equal(summary.date, end);
  for (const override of [
    { status: "CHECKOUT_PENDING" },
    { trialStartedAt: null },
    { providerCheckoutAttemptedAt: null },
    { cancelAtPeriodEnd: true },
    { status: "CANCELLED" },
  ]) {
    assert.equal(
      billingPaymentSummary({ ...base, ...override }, now).amountMinor,
      null,
    );
  }
  assert.equal(billingPaymentSummary(base, end).amountMinor, null);
  const legacy = billingPaymentSummary(
    {
      ...base,
      providerSubscriptionId: null,
      trialEndsAt: new Date(+now + TRIAL_DURATION),
    },
    now,
  );
  assert.equal(legacy.label, "Legacy free trial");
  assert.equal(legacy.amountMinor, null);
});

test("renewal estimates require a future paid period and no plan change", () => {
  const active = {
    ...base,
    status: "ACTIVE",
    currentPeriodEnd: end,
    payments: [{ status: "SUCCEEDED" }],
  };
  assert.equal(billingPaymentSummary(active, now).amountMinor, 49900);
  for (const override of [
    { payments: [{ status: "FAILED" }] },
    { pendingPlanVersion: { displayName: "Professional" } },
    { cancelAtPeriodEnd: true },
    { providerSubscriptionId: null },
    { currentPeriodEnd: now },
    { status: "EXPIRED" },
  ]) {
    assert.equal(
      billingPaymentSummary({ ...active, ...override }, now).amountMinor,
      null,
    );
  }
});

test("failed payment recovery never promises a retry amount or access", () => {
  const overdue = { ...base, status: "PAST_DUE", graceUntil: now };
  assert.equal(
    billingPaymentSummary(overdue, now).label,
    "Payment recovery overdue",
  );
  const recovery = billingPaymentSummary(
    { ...overdue, graceUntil: end },
    now,
  );
  assert.equal(recovery.label, "Payment recovery required");
  assert.equal(recovery.amountMinor, null);
});
