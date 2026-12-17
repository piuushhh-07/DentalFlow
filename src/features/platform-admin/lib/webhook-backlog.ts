import type { PrismaClient } from "@prisma/client";

import { webhookLeaseMs } from "@/features/billing/lib/webhook-lease";

const buckets = [
  "FAILED",
  "PENDING_OVERDUE",
  "PROCESSING_STALE",
  "PROCESSING_MISSING_LEASE",
] as const;

type Bucket = (typeof buckets)[number];

export function summarizeWebhookBacklog(
  rows: readonly { bucket: string; count: bigint }[],
) {
  const counts = Object.fromEntries(
    buckets.map((bucket) => [bucket, 0]),
  ) as Record<Bucket, number>;
  const seen = new Set<string>();
  for (const { bucket, count } of rows) {
    if (
      !Object.prototype.hasOwnProperty.call(counts, bucket) ||
      seen.has(bucket) ||
      typeof count !== "bigint" ||
      count < BigInt(0) ||
      count > BigInt(Number.MAX_SAFE_INTEGER)
    ) {
      throw new Error("Invalid webhook backlog aggregate.");
    }
    seen.add(bucket);
    counts[bucket as Bucket] = Number(count);
  }
  return counts;
}

// Only fixed aggregate buckets leave the database. No event IDs, payloads,
// customer identifiers, or error details are selected.
export async function readWebhookBacklog(
  db: Pick<PrismaClient, "$queryRaw">,
  now = new Date(),
) {
  if (!Number.isFinite(now.getTime())) {
    throw new Error("Invalid webhook backlog observation time.");
  }
  const cutoff = new Date(now.getTime() - webhookLeaseMs);
  const rows = await db.$queryRaw<Array<{ bucket: string; count: bigint }>>`
    SELECT bucket, count(*) AS count
    FROM (
      SELECT CASE
        WHEN status = 'FAILED' THEN 'FAILED'
        WHEN status = 'PENDING' AND "receivedAt" <= ${cutoff}
          THEN 'PENDING_OVERDUE'
        WHEN status = 'PROCESSING' AND "processingStartedAt" IS NULL
          THEN 'PROCESSING_MISSING_LEASE'
        WHEN status = 'PROCESSING' AND "processingStartedAt" <= ${cutoff}
          THEN 'PROCESSING_STALE'
      END AS bucket
      FROM public.billing_webhook_events
      WHERE status IN ('FAILED', 'PENDING', 'PROCESSING')
    ) events
    WHERE bucket IS NOT NULL
    GROUP BY bucket
  `;
  return summarizeWebhookBacklog(rows);
}
