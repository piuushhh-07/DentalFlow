import "server-only";

import { notFound } from "next/navigation";

import { prisma } from "@/lib/db/prisma";
import { fetchRazorpayTestPayment } from "@/features/billing/lib/razorpay-client";

import { readPaymentTrends } from "./payment-trends";
import { readPaidClinicCohorts } from "./paid-clinic-cohorts";
import { readLifecycleAnalytics } from "./lifecycle-analytics";
import {
  providerCheckEnabled,
  readProviderPaymentCheck,
} from "./provider-payment-check";
import {
  readBillingReconciliation,
  readFailedPaymentRecoveryReconciliation,
} from "./billing-reconciliation";
import { readRecordedReceipts, receiptOperatorIds } from "./recorded-receipts";
import { readRecurringEstimates } from "./recurring-estimates";
import { requirePlatformAdmin } from "./server-auth";

export async function loadRecordedReceipts() {
  const allowed = receiptOperatorIds(process.env);
  if (allowed.length === 0) notFound();
  await requirePlatformAdmin("VIEW_RECORDED_RECEIPTS", allowed);
  const asOf = new Date();
  const [
    receipts,
    estimates,
    lifecycle,
    reconciliation,
    failedPaymentRecovery,
    trends,
    cohorts,
  ] = await Promise.all([
    readRecordedReceipts(prisma, asOf),
    readRecurringEstimates(prisma, asOf),
    readLifecycleAnalytics(prisma, asOf),
    readBillingReconciliation(prisma, asOf).catch((error: unknown) => {
      console.error("Platform billing reconciliation unavailable.", {
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
      return null;
    }),
    readFailedPaymentRecoveryReconciliation(prisma, asOf).catch(
      (error: unknown) => {
        console.error("Failed-payment reconciliation unavailable.", {
          errorName: error instanceof Error ? error.name : "UnknownError",
        });
        return null;
      },
    ),
    readPaymentTrends(prisma, asOf).catch(() => null),
    readPaidClinicCohorts(prisma, asOf).catch(() => null),
  ]);
  const providerCheck = providerCheckEnabled(process.env)
    ? await readProviderPaymentCheck(
        prisma,
        fetchRazorpayTestPayment,
        asOf,
      ).catch(() => null)
    : null;
  return {
    ...receipts,
    estimates,
    lifecycle,
    reconciliation,
    failedPaymentRecovery,
    providerCheck,
    trends,
    cohorts,
  };
}
