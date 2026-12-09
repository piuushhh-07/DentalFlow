import "server-only";

import { notFound } from "next/navigation";

import { prisma } from "@/lib/db/prisma";

import { readRecordedReceipts, receiptOperatorIds } from "./recorded-receipts";
import { readRecurringEstimates } from "./recurring-estimates";
import { requirePlatformAdmin } from "./server-auth";

export async function loadRecordedReceipts() {
  const allowed = receiptOperatorIds(process.env);
  if (allowed.length === 0) notFound();
  const admin = await requirePlatformAdmin("VIEW_RECORDED_RECEIPTS");
  if (!allowed.includes(admin.userId)) notFound();
  const asOf = new Date();
  const [receipts, estimates] = await Promise.all([
    readRecordedReceipts(prisma, asOf),
    readRecurringEstimates(prisma, asOf),
  ]);
  return { ...receipts, estimates };
}
