import assert from "node:assert/strict";
import test from "node:test";

import type { PrismaClient } from "@prisma/client";

import {
  readBillingReconciliation,
  readFailedPaymentRecoveryReconciliation,
  summarizeBillingReconciliation,
  summarizeFailedPaymentRecovery,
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
  // A payment inside the window can have a processed capture just before it.
  const evidence = queryText
    .split("eligible_charge_events AS")[1]
    .split("successful_payments AS")[0];
  assert.doesNotMatch(evidence, /event\."eventCreatedAt" >=/);
  assert.match(evidence, /event\."eventCreatedAt" </);
  assert.match(
    queryText,
    /processed_charge_events AS [\s\S]*?FROM eligible_charge_events event\s+WHERE event\."eventCreatedAt" >=/,
  );
  assert.match(queryText, /'\{payment,status\}' = 'captured'/);
  assert.match(queryText, /\? 'invoiceId'/);
  assert.doesNotMatch(queryText, /customerId|patient/);
});

test("failed-payment reconciliation separates recovered and unresolved failures", () => {
  assert.deepEqual(
    summarizeFailedPaymentRecovery({
      failedPayments: BigInt(4),
      recoveredPayments: BigInt(1),
      unresolvedFailures: BigInt(3),
    }),
    {
      failedPayments: 4,
      recoveredPayments: 1,
      unresolvedFailures: 3,
    },
  );

  assert.throws(() =>
    summarizeFailedPaymentRecovery({
      failedPayments: BigInt(2),
      recoveredPayments: BigInt(2),
      unresolvedFailures: BigInt(1),
    }),
  );
  assert.throws(() =>
    summarizeFailedPaymentRecovery({
      failedPayments: BigInt(1),
      recoveredPayments: BigInt(Number.MAX_SAFE_INTEGER) + BigInt(1),
      unresolvedFailures: BigInt(0),
    }),
  );
});

test("failed-payment reconciliation queries bounded local webhook failures", async () => {
  let queryText = "";
  const db = {
    $queryRaw: async (strings: TemplateStringsArray) => {
      queryText = strings.join(" ");
      return [
        {
          failedPayments: BigInt(3),
          recoveredPayments: BigInt(1),
          unresolvedFailures: BigInt(2),
        },
      ];
    },
  } as unknown as Pick<PrismaClient, "$queryRaw">;
  const asOf = new Date("2026-02-01T00:00:00.000Z");
  const report = await readFailedPaymentRecoveryReconciliation(db, asOf);

  assert.equal(report.failedPayments, 3);
  assert.equal(report.recoveredPayments, 1);
  assert.equal(report.unresolvedFailures, 2);
  assert.equal(report.start.toISOString(), "2026-01-02T00:00:00.000Z");
  assert.equal(report.end, asOf);
  assert.match(queryText, /billing_webhook_events/);
  assert.match(queryText, /subscription\.pending/);
  assert.match(queryText, /subscription\.halted/);
  assert.match(queryText, /subscription\.charged/);
  assert.match(queryText, /payment,status.*failed/);
  assert.match(queryText, /payment,status.*captured/);
  assert.match(queryText, /providerPaymentId/);
  assert.doesNotMatch(queryText, /customerId|patient/);
});
