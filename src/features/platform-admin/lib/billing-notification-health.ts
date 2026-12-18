import type { PrismaClient } from "@prisma/client";

type Row = {
  checkpointUpdatedAt: Date | null;
  lastCompletedAt: Date | null;
  due: bigint;
  expired: bigint;
  uncertain: bigint;
  dead: bigint;
};

function validDate(value: Date | null) {
  if (value === null) return true;
  return value instanceof Date && Number.isFinite(value.getTime());
}

function count(value: bigint) {
  if (
    typeof value !== "bigint" ||
    value < BigInt(0) ||
    value > BigInt(Number.MAX_SAFE_INTEGER)
  ) {
    throw new Error("Invalid billing notification aggregate.");
  }
  return Number(value);
}

export function summarizeBillingNotificationHealth(rows: readonly Row[]) {
  const row = rows[0];
  if (
    rows.length !== 1 ||
    !row ||
    !validDate(row.checkpointUpdatedAt) ||
    !validDate(row.lastCompletedAt) ||
    (row.lastCompletedAt !== null && row.checkpointUpdatedAt === null)
  ) {
    throw new Error("Invalid billing notification observation.");
  }
  return {
    checkpointUpdatedAt: row.checkpointUpdatedAt,
    lastCompletedAt: row.lastCompletedAt,
    due: count(row.due),
    expired: count(row.expired),
    uncertain: count(row.uncertain),
    dead: count(row.dead),
  };
}

// One aggregate snapshot, with no recipient, clinic, cursor or message IDs.
// A missing table/query failure must be shown as unavailable, not zero.
export async function readBillingNotificationHealth(
  db: Pick<PrismaClient, "$queryRaw">,
  now = new Date(),
) {
  if (!Number.isFinite(now.getTime())) {
    throw new Error("Invalid billing notification observation time.");
  }
  const rows = await db.$queryRaw<Row[]>`
    SELECT
      (SELECT "updatedAt" FROM public.billing_notification_scan_checkpoint
        WHERE id = 1) AS "checkpointUpdatedAt",
      (SELECT "lastCompletedAt"
        FROM public.billing_notification_scan_checkpoint
        WHERE id = 1) AS "lastCompletedAt",
      (SELECT count(*) FROM public.billing_notification_deliveries
        WHERE status IN ('PENDING', 'RETRY')
          AND "nextAttemptAt" <= ${now}) AS due,
      (SELECT count(*) FROM public.billing_notification_deliveries
        WHERE status = 'PROCESSING'
          AND ("processingUntil" IS NULL OR "processingUntil" <= ${now}))
        AS expired,
      (SELECT count(*) FROM public.billing_notification_deliveries
        WHERE status = 'UNCERTAIN') AS uncertain,
      (SELECT count(*) FROM public.billing_notification_deliveries
        WHERE status = 'DEAD') AS dead
  `;
  return summarizeBillingNotificationHealth(rows);
}
