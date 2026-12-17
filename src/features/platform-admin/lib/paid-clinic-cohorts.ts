import type { PrismaClient } from "@prisma/client";

import { paymentTrendWindow } from "./payment-trends";

type CohortRow = {
  prior: bigint;
  current: bigint;
  returning: bigint;
};

export function summarizePaidClinicCohorts(row: CohortRow) {
  const values = [row.prior, row.current, row.returning];
  if (
    values.some((value) => typeof value !== "bigint" || value < BigInt(0)) ||
    row.returning > row.prior ||
    row.returning > row.current
  ) {
    throw new Error("Invalid paid clinic cohort aggregate.");
  }

  const repeatRate =
    row.prior === BigInt(0)
      ? null
      : Number(
          (row.returning * BigInt(1000) + row.prior / BigInt(2)) / row.prior,
        ) / 10;

  return {
    ...row,
    priorOnly: row.prior - row.returning,
    currentOnly: row.current - row.returning,
    repeatRate,
  };
}

// Payment activity, not contractual retention: annual billing, cancellations,
// failed payments and historical deletions can affect the result.
export async function readPaidClinicCohorts(
  db: Pick<PrismaClient, "$queryRaw">,
  asOf = new Date(),
) {
  const window = paymentTrendWindow(asOf);
  const { start, currentStart, end } = window;
  const rows = await db.$queryRaw<CohortRow[]>`
    WITH clinic_activity AS (
      SELECT "clinicId",
             bool_or("paidAt" < ${currentStart}) AS prior,
             bool_or("paidAt" >= ${currentStart}) AS current
      FROM public.billing_payments
      WHERE status = 'SUCCEEDED'
        AND currency = 'INR'
        AND "amountMinor" > 0
        AND "paidAt" >= ${start}
        AND "paidAt" < ${end}
      GROUP BY "clinicId"
    )
    SELECT count(*) FILTER (WHERE prior) AS prior,
           count(*) FILTER (WHERE current) AS current,
           count(*) FILTER (WHERE prior AND current) AS returning
    FROM clinic_activity
  `;
  if (rows.length !== 1 || !rows[0]) {
    throw new Error("Invalid paid clinic cohort row.");
  }
  return { ...window, ...summarizePaidClinicCohorts(rows[0]) };
}
