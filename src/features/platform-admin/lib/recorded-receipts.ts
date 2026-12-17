import type { PrismaClient } from "@prisma/client";

import { platformAdminIds } from "./authorization";

export function receiptOperatorIds(env: Record<string, string | undefined>) {
  if (env.DENTALFLOW_PLATFORM_RECEIPTS_ENABLED !== "true") return [];
  const ids = env.DENTALFLOW_PLATFORM_RECEIPTS_USER_IDS;
  return platformAdminIds({
    DENTALFLOW_PLATFORM_ADMIN_ENABLED: env.DENTALFLOW_PLATFORM_ADMIN_ENABLED,
    DENTALFLOW_PLATFORM_ADMIN_USER_IDS: ids,
  });
}

export function receiptWindow(asOf: Date) {
  if (!Number.isFinite(asOf.getTime())) throw new Error("Invalid report date.");
  const start = new Date(asOf.getTime() - 30 * 24 * 60 * 60 * 1000);
  if (!Number.isFinite(start.getTime()))
    throw new Error("Invalid report date.");
  return { start, end: asOf };
}

export function formatRecordedRupees(minor: bigint) {
  if (minor < BigInt(0)) throw new Error("Invalid recorded payment total.");
  const rupees = minor / BigInt(100);
  const paise = String(minor % BigInt(100)).padStart(2, "0");
  return "₹" + new Intl.NumberFormat("en-IN").format(rupees) + "." + paise;
}

// Stored gross INR payments only, not live provider reconciliation or net revenue.
// Synthetic records may be present. Never return clinic or payment identifiers.
export async function readRecordedReceipts(
  db: Pick<PrismaClient, "$queryRaw">,
  asOf = new Date(),
) {
  const { start, end } = receiptWindow(asOf);
  type ReceiptRow = { count: bigint; amountMinor: bigint };
  const rows = await db.$queryRaw<ReceiptRow[]>`
    SELECT count(*) AS count,
           COALESCE(sum("amountMinor"), 0)::bigint AS "amountMinor"
    FROM public.billing_payments
    WHERE status = 'SUCCEEDED'
      AND currency = 'INR'
      AND "amountMinor" > 0
      AND "paidAt" >= ${start}
      AND "paidAt" < ${end}
  `;
  const row = rows[0];
  if (
    rows.length !== 1 ||
    !row ||
    typeof row.count !== "bigint" ||
    typeof row.amountMinor !== "bigint" ||
    row.count < BigInt(0) ||
    row.amountMinor < BigInt(0)
  ) {
    throw new Error("Invalid recorded payment aggregate.");
  }
  return { count: row.count, amountMinor: row.amountMinor, start, end };
}
