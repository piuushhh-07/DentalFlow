import assert from "node:assert/strict";
import test from "node:test";
import { billingReminder } from "./billing-reminder";
import { TRIAL_DURATION } from "./trial-window";

const start = new Date("2026-12-07T10:00:00Z");
const deadline = new Date(+start + 600000);
const end = new Date(+deadline + TRIAL_DURATION);
const near = new Date(+end - 86_400_000);
const base = {
  status: "TRIALING",
  providerSubscriptionId: "sub_fixture",
  checkoutExpiresAt: deadline,
  providerCheckoutAttemptedAt: start,
  trialStartedAt: start,
  trialEndsAt: end,
  currentPeriodEnd: null,
  graceUntil: null,
  cancelAtPeriodEnd: false,
  pendingPlanVersion: null,
  planVersion: { amountMinor: 49900, currency: "INR" },
  payments: [],
};

test("only upcoming verified trials receive first charge reminders", () => {
  assert.equal(billingReminder(base, start), null);
  assert.equal(billingReminder(base, end), null);
  assert.equal(billingReminder(base, near)?.kind, "FIRST_CHARGE");
  assert.equal(billingReminder(base, near)?.amountMinor, 49900);
  for (const override of [
    { status: "CHECKOUT_PENDING" },
    { trialStartedAt: null },
    { providerCheckoutAttemptedAt: null },
    { status: "CANCELLED" },
  ]) {
    assert.equal(billingReminder({ ...base, ...override }, near), null);
  }
  const legacy = billingReminder(
    {
      ...base,
      providerSubscriptionId: null,
      trialEndsAt: new Date(+start + TRIAL_DURATION),
    },
    near,
  );
  assert.equal(legacy?.kind, "TRIAL_END");
  assert.equal(legacy?.amountMinor, null);
});

test("renewal reminder requires a paid period and confirmed plan", () => {
  const active = {
    ...base,
    status: "ACTIVE",
    currentPeriodEnd: end,
    payments: [{ status: "SUCCEEDED" }],
  };
  assert.equal(billingReminder(active, near)?.kind, "RENEWAL");
  assert.equal(billingReminder(active, start), null);
  assert.equal(
    billingReminder({ ...active, pendingPlanVersion: {} }, near),
    null,
  );
  assert.equal(billingReminder({ ...active, payments: [] }, near), null);
  const cancelled = billingReminder(
    { ...active, cancelAtPeriodEnd: true },
    near,
  );
  assert.equal(cancelled?.kind, "CANCELLATION");
  assert.equal(cancelled?.amountMinor, null);
});

test("recovery notices never claim that access or a retry is guaranteed", () => {
  const recovery = billingReminder(
    { ...base, status: "PAST_DUE", graceUntil: end },
    near,
  );
  assert.equal(recovery?.kind, "RECOVERY");
  assert.equal(recovery?.amountMinor, null);
  assert.equal(recovery?.date, end);
});
