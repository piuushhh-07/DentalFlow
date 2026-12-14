import assert from "node:assert/strict";
import test from "node:test";
import {
  matchesCapturedCharge,
  verifyChargePeriod,
  verifyTrialCancellation,
} from "./staging-charge-evidence";

test("only an immediate, matching, unpaid trial cancellation counts", () => {
  const trialStartedAt = new Date("2026-12-14T06:30:00Z");
  const firstChargeAt = Date.parse("2026-12-21T06:40:00Z");
  const providerId = "sub_fixture";
  const planId = "plan_fixture";
  const expected = { providerId, planId, trialStartedAt, firstChargeAt };
  const local = {
    status: "CANCELLED",
    providerSubscriptionId: providerId,
    cancelAtPeriodEnd: false,
    cancelledAt: new Date(firstChargeAt - 1),
  };
  const remote = {
    id: providerId,
    plan_id: planId,
    status: "cancelled",
    paid_count: 0,
  };
  verifyTrialCancellation(expected, local, remote);
  for (const change of [
    { status: "TRIALING" },
    { providerSubscriptionId: "sub_other" },
    { cancelAtPeriodEnd: true },
    { cancelledAt: null },
    { cancelledAt: new Date(+trialStartedAt - 1) },
    { cancelledAt: new Date(firstChargeAt) },
  ]) {
    assert.throws(() =>
      verifyTrialCancellation(expected, { ...local, ...change }, remote),
    );
  }
  for (const change of [
    { id: "sub_other" },
    { plan_id: "plan_other" },
    { status: "authenticated" },
    { paid_count: 1 },
    { paid_count: undefined },
  ]) {
    assert.throws(() =>
      verifyTrialCancellation(expected, local, { ...remote, ...change }),
    );
  }
});

test("a captured charge must match the subscription, plan, receipt, amount and currency", () => {
  const subscription = { id: "sub_fixture", planId: "plan_fixture" };
  const payment = {
    id: "pay_fixture",
    status: "captured",
    amount: 49900,
    currency: "INR",
  };
  const receipt = {
    providerPaymentId: payment.id,
    amountMinor: payment.amount,
    currency: payment.currency,
  };
  const matches = (payload: unknown) =>
    matchesCapturedCharge(payload, subscription, receipt);
  assert.ok(matches({ subscription, payment }));
  for (const payload of [
    null,
    { subscription },
    { subscription: { ...subscription, id: "sub_other" }, payment },
    { subscription: { id: subscription.id }, payment },
    { subscription: { ...subscription, planId: null }, payment },
    { subscription: { ...subscription, planId: "plan_other" }, payment },
    ...[
      { id: "pay_other" },
      { status: "authorized" },
      { amount: 99900 },
      { currency: "USD" },
    ].map((change) => ({ subscription, payment: { ...payment, ...change } })),
  ])
    assert.equal(matches(payload), false);
});

test("a charge must cover a valid period starting at the scheduled boundary", () => {
  const start = "2026-12-20T10:00:00.000Z";
  const end = "2027-01-20T10:00:00.000Z";
  const expected = Date.parse(start);
  const payload = { subscription: { currentStart: start, currentEnd: end } };
  assert.deepEqual(verifyChargePeriod(payload, expected), {
    start: expected,
    end: Date.parse(end),
  });
  assert.throws(
    () => verifyChargePeriod(payload, expected - 1000),
    /scheduled boundary/,
  );
  assert.throws(
    () => verifyChargePeriod(payload, expected + 1000),
    /scheduled boundary/,
  );
  assert.throws(
    () =>
      verifyChargePeriod(
        { subscription: { currentStart: start, currentEnd: null } },
        expected,
      ),
    /valid billing period/,
  );
  assert.throws(
    () =>
      verifyChargePeriod(
        { subscription: { currentStart: start, currentEnd: start } },
        expected,
      ),
    /end after/,
  );
});
