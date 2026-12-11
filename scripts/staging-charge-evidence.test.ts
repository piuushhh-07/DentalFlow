import assert from "node:assert/strict";
import test from "node:test";
import {
  matchesCapturedCharge,
  verifyChargePeriod,
} from "./staging-charge-evidence";

test("a captured charge must match the subscription, receipt, amount and currency", () => {
  const subscription = { id: "sub_fixture" };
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
    matchesCapturedCharge(payload, subscription.id, receipt);
  assert.ok(matches({ subscription, payment }));
  for (const payload of [
    null,
    { subscription },
    { subscription: { id: "sub_other" }, payment },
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
