import "server-only";

import { notFound } from "next/navigation";

import { prisma } from "@/lib/db/prisma";

import { readLifecycleAnalytics } from "./lifecycle-analytics";
import { readBillingReconciliation } from "./billing-reconciliation";
import { readRecordedReceipts, receiptOperatorIds } from "./recorded-receipts";
import { readRecurringEstimates } from "./recurring-estimates";
import { requirePlatformAdmin } from "./server-auth";

export async function loadRecordedReceipts() {
  const allowed = receiptOperatorIds(process.env);
  if (allowed.length === 0) notFound();
  await requirePlatformAdmin("VIEW_RECORDED_RECEIPTS", allowed);
  const asOf = new Date();
  const [receipts, estimates, lifecycle, reconciliation] = await Promise.all([
    readRecordedReceipts(prisma, asOf),
    readRecurringEstimates(prisma, asOf),
    readLifecycleAnalytics(prisma, asOf),
    readBillingReconciliation(prisma, asOf).catch((error: unknown) => {
      console.error("Platform billing reconciliation unavailable.", {
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
      return null;
    }),
  ]);
  return { ...receipts, estimates, lifecycle, reconciliation };
}
