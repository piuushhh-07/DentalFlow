import type { PrismaClient } from "@prisma/client";

import { paymentTrendWindow } from "./payment-trends";

export const platformSubscriptionStates = [
  "ACTIVE",
  "TRIALING",
  "CHECKOUT_PENDING",
  "PAST_DUE",
  "GRACE_PERIOD",
  "CANCEL_AT_PERIOD_END",
  "PAUSED",
  "CANCELLED",
  "EXPIRED",
  "FAILED",
  "NO_SUBSCRIPTION",
] as const;

type State = (typeof platformSubscriptionStates)[number];

export function summarizePlatformOverview(
  rows: readonly { status: string; count: bigint }[],
) {
  const counts = Object.fromEntries(
    platformSubscriptionStates.map((status) => [status, 0]),
  ) as Record<State, number>;
  const seen = new Set<string>();
  let total = 0;

  for (const { status, count } of rows) {
    if (
      !Object.prototype.hasOwnProperty.call(counts, status) ||
      seen.has(status) ||
      typeof count !== "bigint" ||
      count < BigInt(0) ||
      count > BigInt(Number.MAX_SAFE_INTEGER)
    ) {
      throw new Error("Invalid platform overview aggregate.");
    }
    seen.add(status);
    counts[status as State] = Number(count);
    total += Number(count);
  }
  if (!Number.isSafeInteger(total)) {
    throw new Error("Invalid platform overview total.");
  }

  return { total, counts };
}

type OverviewRow = {
  status: string;
  count: bigint;
  prior: bigint;
  current: bigint;
};

export function summarizeClinicRegistrations(rows: readonly OverviewRow[]) {
  let prior = BigInt(0);
  let current = BigInt(0);
  for (const row of rows) {
    if (
      typeof row.prior !== "bigint" ||
      typeof row.current !== "bigint" ||
      row.prior < BigInt(0) ||
      row.current < BigInt(0) ||
      row.prior + row.current > row.count
    ) {
      throw new Error("Invalid registration aggregate.");
    }
    prior += row.prior;
    current += row.current;
  }
  return { prior, current, change: current - prior };
}

// Aggregate only. The latest record uses the same ordering as clinic billing.
// No clinic IDs, provider IDs, contact details or clinical data leave SQL.
export async function readPlatformOverview(
  db: Pick<PrismaClient, "$queryRaw">,
  asOf = new Date(),
) {
  const { start, currentStart, end } = paymentTrendWindow(asOf);
  const rows = await db.$queryRaw<OverviewRow[]>`
    SELECT COALESCE(latest.status::text, 'NO_SUBSCRIPTION') AS status,
           count(*) AS count,
           count(*) FILTER (WHERE clinic."createdAt" >= ${start}
                             AND clinic."createdAt" < ${currentStart}) AS prior,
           count(*) FILTER (WHERE clinic."createdAt" >= ${currentStart}
                             AND clinic."createdAt" < ${end}) AS current
    FROM public.clinics clinic
    LEFT JOIN LATERAL (
      SELECT subscription.status
      FROM public.clinic_subscriptions subscription
      WHERE subscription."clinicId" = clinic.id
      ORDER BY subscription."createdAt" DESC, subscription.id DESC
      LIMIT 1
    ) latest ON true
    GROUP BY COALESCE(latest.status::text, 'NO_SUBSCRIPTION')
  `;
  return {
    ...summarizePlatformOverview(rows),
    registrations: summarizeClinicRegistrations(rows),
  };
}
