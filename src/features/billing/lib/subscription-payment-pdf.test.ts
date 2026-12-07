import assert from "node:assert/strict";
import test from "node:test";
import { subscriptionPaymentPdf } from "./subscription-payment-pdf";

const payment = {
  providerPaymentId: "pay_fixture",
  amountMinor: 49900,
  currency: "INR",
  status: "SUCCEEDED",
  paidAt: new Date("2026-12-07T00:00:00Z"),
};

test("payment PDF contains a valid ASCII cross-reference and record details", () => {
  const pdf = new TextDecoder().decode(subscriptionPaymentPdf(payment));
  assert.ok(pdf.startsWith("%PDF-1.4\n"));
  assert.ok(pdf.endsWith("%%EOF\n"));
  assert.ok(pdf.includes("INR 499.00"));
  assert.ok(pdf.includes("pay_fixture"));
  assert.ok(pdf.includes("Not a tax invoice"));
  const match = /startxref\n(\d+)\n/.exec(pdf);
  assert.ok(match);
  const xref = pdf.slice(Number(match[1])).split("\n");
  assert.equal(xref[0], "xref");
  assert.equal(xref[1], "0 7");
  for (let index = 1; index <= 6; index++) {
    const offset = Number(xref[index + 2].slice(0, 10));
    assert.ok(pdf.slice(offset).startsWith(`${index} 0 obj\n`));
  }
  const stream = /<< \/Length (\d+) >>\nstream\n([\s\S]*?)endstream/.exec(pdf);
  assert.ok(stream);
  assert.equal(Number(stream[1]), stream[2].length);
});

test("PDF refuses ineligible payments and malformed references", () => {
  for (const override of [
    { status: "FAILED" },
    { status: "REFUNDED" },
    { paidAt: null },
    { currency: "USD" },
    { amountMinor: 0 },
    { providerPaymentId: "pay_bad) Tj" },
    { providerPaymentId: "pay_" + "x".repeat(65) },
  ]) {
    assert.throws(() => subscriptionPaymentPdf({ ...payment, ...override }));
  }
});
