import assert from "node:assert/strict";
import test from "node:test";
import { matchesCapturedCharge } from "./staging-charge-evidence";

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
