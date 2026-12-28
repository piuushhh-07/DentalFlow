import type { PrismaClient } from "@prisma/client";

import { receiptWindow } from "./recorded-receipts";

type ReconciliationRow = {
  succeededPayments: bigint;
  matchedPayments: bigint;
  paymentsWithoutEvent: bigint;
  paymentMismatches: bigint;
  processedChargeEvents: bigint;
  chargeEventsWithoutPayment: bigint;
};

export type BillingReconciliation = {
  succeededPayments: number;
  matchedPayments: number;
  paymentsWithoutEvent: number;
  paymentMismatches: number;
  processedChargeEvents: number;
  chargeEventsWithoutPayment: number;
};

export type FailedPaymentRecoveryReconciliation = {
  failedPayments: number;
  recoveredPayments: number;
  unresolvedFailures: number;
  start: Date;
  end: Date;
};

type FailedPaymentRecoveryRow = {
  failedPayments: bigint;
  recoveredPayments: bigint;
  unresolvedFailures: bigint;
};

const countKeys = [
  "succeededPayments",
  "matchedPayments",
  "paymentsWithoutEvent",
  "paymentMismatches",
  "processedChargeEvents",
  "chargeEventsWithoutPayment",
] as const satisfies readonly (keyof ReconciliationRow)[];

export function summarizeBillingReconciliation(
  row: ReconciliationRow,
): BillingReconciliation {
  const counts = Object.fromEntries(
    countKeys.map((key) => {
      const value = row[key];
      if (
        typeof value !== "bigint" ||
        value < BigInt(0) ||
        value > BigInt(Number.MAX_SAFE_INTEGER)
      ) {
        throw new Error("Invalid billing reconciliation aggregate.");
      }
      return [key, Number(value)];
    }),
  ) as BillingReconciliation;

  if (
    counts.matchedPayments +
      counts.paymentsWithoutEvent +
      counts.paymentMismatches !==
      counts.succeededPayments ||
    counts.chargeEventsWithoutPayment > counts.processedChargeEvents
  ) {
    throw new Error("Inconsistent billing reconciliation aggregate.");
  }
  return counts;
}

// Compares only the sanitized local webhook ledger and stored payment rows.
// It is not an independent provider reconciliation.
export async function readBillingReconciliation(
  db: Pick<PrismaClient, "$queryRaw">,
  asOf = new Date(),
) {
  const { start, end } = receiptWindow(asOf);
  const rows = await db.$queryRaw<ReconciliationRow[]>`
    WITH eligible_payments AS NOT MATERIALIZED (
      SELECT payment."providerPaymentId", payment."providerInvoiceId",
             payment."amountMinor", payment.currency, payment."paidAt",
             subscription."providerSubscriptionId"
      FROM public.billing_payments payment
      LEFT JOIN public.clinic_subscriptions subscription
        ON subscription.id = payment."subscriptionId"
       AND subscription."clinicId" = payment."clinicId"
      WHERE payment.status = 'SUCCEEDED'
        AND payment.currency = 'INR'
        AND payment."amountMinor" > 0
        AND payment."paidAt" < ${end}
    ),
    -- Match evidence as of the cutoff, including captures preceding a
    -- payment across midnight. Only the event count uses the lower bound.
    eligible_charge_events AS NOT MATERIALIZED (
      SELECT event.payload, event."eventCreatedAt"
      FROM public.billing_webhook_events event
      WHERE event.status = 'PROCESSED'
        AND event."eventType" = 'subscription.charged'
        AND event.payload->>'eventType' = 'subscription.charged'
        AND event."eventCreatedAt" < ${end}
        AND event."processedAt" < ${end}
    ),
    successful_payments AS (
      SELECT * FROM eligible_payments
      WHERE "paidAt" >= ${start}
    ),
    processed_charge_events AS (
      SELECT payload FROM eligible_charge_events event
      WHERE event."eventCreatedAt" >= ${start}
        AND payload #>> '{payment,currency}' = 'INR'
    ),
    payment_matches AS (
      SELECT payment."providerPaymentId",
             EXISTS (
               SELECT 1
               FROM eligible_charge_events event
               WHERE event.payload #>> '{payment,id}' =
                       payment."providerPaymentId"
                 AND event.payload #>> '{payment,status}' = 'captured'
                 AND (event.payload->'payment') ? 'invoiceId'
                 AND event.payload #>> '{payment,amount}' =
                       payment."amountMinor"::text
                 AND event.payload #>> '{payment,currency}' =
                       payment.currency
                 AND event.payload #>> '{subscription,id}' =
                       payment."providerSubscriptionId"
                 AND event.payload #>> '{payment,invoiceId}'
                       IS NOT DISTINCT FROM payment."providerInvoiceId"
             ) AS matched,
             EXISTS (
               SELECT 1
               FROM eligible_charge_events event
               WHERE event.payload #>> '{payment,id}' =
                       payment."providerPaymentId"
             ) AS has_event
      FROM successful_payments payment
    )
    SELECT
      (SELECT count(*) FROM successful_payments)::bigint
        AS "succeededPayments",
      (SELECT count(*) FROM payment_matches WHERE matched)::bigint
        AS "matchedPayments",
      (SELECT count(*) FROM payment_matches WHERE NOT has_event)::bigint
        AS "paymentsWithoutEvent",
      (SELECT count(*) FROM payment_matches WHERE has_event AND NOT matched)::bigint
        AS "paymentMismatches",
      (SELECT count(*) FROM processed_charge_events)::bigint
        AS "processedChargeEvents",
      (SELECT count(*)
       FROM processed_charge_events event
       WHERE NOT EXISTS (
         SELECT 1
         FROM eligible_payments payment
         WHERE event.payload #>> '{payment,status}' = 'captured'
           AND (event.payload->'payment') ? 'invoiceId'
           AND event.payload #>> '{payment,id}' =
                 payment."providerPaymentId"
           AND event.payload #>> '{payment,amount}' =
                 payment."amountMinor"::text
           AND event.payload #>> '{payment,currency}' =
                 payment.currency
           AND event.payload #>> '{subscription,id}' =
                 payment."providerSubscriptionId"
           AND event.payload #>> '{payment,invoiceId}'
                 IS NOT DISTINCT FROM payment."providerInvoiceId"
       ))::bigint AS "chargeEventsWithoutPayment"
  `;
  if (rows.length !== 1 || !rows[0]) {
    throw new Error("Invalid billing reconciliation aggregate row.");
  }
  return {
    ...summarizeBillingReconciliation(rows[0]),
    start,
    end,
  };
}

export function summarizeFailedPaymentRecovery(
  row: FailedPaymentRecoveryRow,
): Omit<FailedPaymentRecoveryReconciliation, "start" | "end"> {
  const keys = [
    "failedPayments",
    "recoveredPayments",
    "unresolvedFailures",
  ] as const;
  const counts = Object.fromEntries(
    keys.map((key) => {
      const value = row[key];
      if (
        typeof value !== "bigint" ||
        value < BigInt(0) ||
        value > BigInt(Number.MAX_SAFE_INTEGER)
      ) {
        throw new Error("Invalid failed-payment reconciliation aggregate.");
      }
      return [key, Number(value)];
    }),
  ) as Record<(typeof keys)[number], number>;

  if (
    counts.recoveredPayments + counts.unresolvedFailures !==
    counts.failedPayments
  ) {
    throw new Error("Inconsistent failed-payment reconciliation aggregate.");
  }
  return counts;
}

export async function readFailedPaymentRecoveryReconciliation(
  db: Pick<PrismaClient, "$queryRaw">,
  asOf = new Date(),
): Promise<FailedPaymentRecoveryReconciliation> {
  const { start, end } = receiptWindow(asOf);
  const rows = await db.$queryRaw<FailedPaymentRecoveryRow[]>`
    WITH failed_payment_events AS NOT MATERIALIZED (
      SELECT DISTINCT event.payload #>> '{payment,id}' AS "providerPaymentId"
      FROM public.billing_webhook_events event
      WHERE event.status = 'PROCESSED'
        AND event."eventType" IN ('subscription.pending', 'subscription.halted')
        AND event.payload #>> '{payment,status}' = 'failed'
        AND event.payload #>> '{payment,currency}' = 'INR'
        AND event."eventCreatedAt" >= ${start}
        AND event."eventCreatedAt" < ${end}
    )
    SELECT
      (SELECT count(*) FROM failed_payment_events)::bigint AS "failedPayments",
      (SELECT count(*)
       FROM failed_payment_events failed
       WHERE EXISTS (
         SELECT 1
         FROM public.billing_webhook_events recovered
         WHERE recovered.status = 'PROCESSED'
           AND recovered."eventType" = 'subscription.charged'
           AND recovered.payload #>> '{payment,status}' = 'captured'
           AND recovered.payload #>> '{payment,id}' =
                 failed."providerPaymentId"
           AND recovered."eventCreatedAt" < ${end}
       ))::bigint AS "recoveredPayments",
      (SELECT count(*)
       FROM failed_payment_events failed
       WHERE NOT EXISTS (
         SELECT 1
         FROM public.billing_webhook_events recovered
         WHERE recovered.status = 'PROCESSED'
           AND recovered."eventType" = 'subscription.charged'
           AND recovered.payload #>> '{payment,status}' = 'captured'
           AND recovered.payload #>> '{payment,id}' =
                 failed."providerPaymentId"
           AND recovered."eventCreatedAt" < ${end}
       ))::bigint AS "unresolvedFailures"
  `;
  if (rows.length !== 1 || !rows[0]) {
    throw new Error("Invalid failed-payment reconciliation aggregate row.");
  }
  return {
    ...summarizeFailedPaymentRecovery(rows[0]),
    start,
    end,
  };
}
