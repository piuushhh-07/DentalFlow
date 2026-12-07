import assert from "node:assert/strict";
import test from "node:test";
import {
  billingHistoryFilter,
  billingHistoryPage,
  subscriptionPaymentRecord,
} from "./subscription-payment-record";

test("payment history inputs accept only supported filters and safe pages", () => {
  assert.equal(billingHistoryFilter("FAILED"), "FAILED");
  assert.equal(billingHistoryFilter("REFUNDED"), "REFUNDED");
  assert.equal(billingHistoryFilter("SUCCEEDED"), "SUCCEEDED");
  assert.equal(billingHistoryFilter(["FAILED"]), "ALL");
  assert.equal(billingHistoryFilter("unknown"), "ALL");
  assert.equal(billingHistoryPage("12"), 12);
  for (const value of ["0", "-1", "1.5", "1e3", "999999999999999999"]) {
    assert.equal(billingHistoryPage(value), 1);
  }
});

test("only recorded successful INR payments receive a non-tax record", () => {
  const payment = {
    providerPaymentId: "pay_fixture",
    amountMinor: 49900,
    currency: "INR",
    status: "SUCCEEDED",
    paidAt: new Date("2026-12-07T00:00:00Z"),
  };
  const record = subscriptionPaymentRecord(payment);
  assert.match(record, /INR 499\.00/);
  assert.match(record, /Not a tax invoice/);
  assert.match(record, /pay_fixture/);
  for (const override of [
    { status: "FAILED" },
    { status: "REFUNDED" },
    { paidAt: null },
    { amountMinor: 0 },
    { currency: "USD" },
    { providerPaymentId: "pay_fixture\nInjected" },
  ]) {
    assert.throws(() => subscriptionPaymentRecord({ ...payment, ...override }));
  }
});
