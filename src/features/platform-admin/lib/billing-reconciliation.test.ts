import assert from "node:assert/strict";
import test from "node:test";

import type { PrismaClient } from "@prisma/client";

import {
  readBillingReconciliation,
  summarizeBillingReconciliation,
} from "./billing-reconciliation";

test("stored billing reconciliation separates matches, missing events and mismatches", () => {
  assert.deepEqual(
    summarizeBillingReconciliation({
      succeededPayments: BigInt(5),
      matchedPayments: BigInt(3),
      paymentsWithoutEvent: BigInt(1),
      paymentMismatches: BigInt(1),
      processedChargeEvents: BigInt(4),
      chargeEventsWithoutPayment: BigInt(1),
    }),
    {
      succeededPayments: 5,
      matchedPayments: 3,
      paymentsWithoutEvent: 1,
      paymentMismatches: 1,
      processedChargeEvents: 4,
      chargeEventsWithoutPayment: 1,
    },
  );
});

test("reconciliation rejects unsafe counts and inconsistent aggregates", () => {
  const valid = {
    succeededPayments: BigInt(1),
    matchedPayments: BigInt(1),
    paymentsWithoutEvent: BigInt(0),
    paymentMismatches: BigInt(0),
    processedChargeEvents: BigInt(1),
    chargeEventsWithoutPayment: BigInt(0),
  };
  assert.throws(() =>
    summarizeBillingReconciliation({
      ...valid,
      matchedPayments: BigInt(Number.MAX_SAFE_INTEGER) + BigInt(1),
    }),
  );
  assert.throws(() =>
    summarizeBillingReconciliation({
      ...valid,
      paymentsWithoutEvent: BigInt(1),
    }),
  );
  assert.throws(() =>
    summarizeBillingReconciliation({
      ...valid,
      chargeEventsWithoutPayment: BigInt(2),
    }),
  );
});

test("reconciliation queries only bounded local INR payment and webhook records", async () => {
  const row = {
    succeededPayments: BigInt(1),
    matchedPayments: BigInt(1),
    paymentsWithoutEvent: BigInt(0),
    paymentMismatches: BigInt(0),
    processedChargeEvents: BigInt(1),
    chargeEventsWithoutPayment: BigInt(0),
  };
  let queryText = "";
  const db = {
    $queryRaw: async (strings: TemplateStringsArray) => {
      queryText = strings.join(" ");
      return [row];
    },
  } as unknown as Pick<PrismaClient, "$queryRaw">;
  const asOf = new Date("2026-02-01T00:00:00.000Z");
  const report = await readBillingReconciliation(db, asOf);

  assert.equal(report.succeededPayments, 1);
  assert.equal(report.start.toISOString(), "2026-01-02T00:00:00.000Z");
  assert.equal(report.end, asOf);
  assert.match(queryText, /billing_payments/);
  assert.match(queryText, /billing_webhook_events/);
  assert.match(queryText, /event.status = 'PROCESSED'/);
  assert.match(queryText, /payment.currency = 'INR'/);
  assert.match(queryText, /'subscription\.charged'/);
  assert.match(queryText, /providerPaymentId/);
  assert.match(queryText, /providerSubscriptionId/);
  assert.match(queryText, /providerInvoiceId/);
  assert.match(queryText, /FROM eligible_charge_events event/);
  assert.match(queryText, /FROM eligible_payments payment/);
  assert.match(queryText, /event\."eventCreatedAt" >=/);
  assert.match(queryText, /event\."processedAt" </);
  assert.match(queryText, /'\{payment,status\}' = 'captured'/);
  assert.match(queryText, /\? 'invoiceId'/);
  assert.doesNotMatch(queryText, /customerId|patient/);
});
