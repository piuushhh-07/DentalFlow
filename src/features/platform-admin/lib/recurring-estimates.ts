import type { PrismaClient } from "@prisma/client";

import { DENTALFLOW_COMMERCIAL_PLANS } from "@/features/billing/lib/billing-commercial-plans";

type EstimateRow = {
  code: string;
  count: bigint;
  annualMinor: bigint;
};

export function summarizeRecurringEstimates(rows: readonly EstimateRow[]) {
  const plans = DENTALFLOW_COMMERCIAL_PLANS.map((plan) => ({
    code: plan.code,
    label: plan.displayName,
    interval: plan.interval,
    count: BigInt(0),
    annualMinor: BigInt(0),
  }));
  const seen = new Set<string>();
  for (const row of rows) {
    const plan = plans.find((entry) => entry.code === row.code);
    if (
      !plan ||
      seen.has(row.code) ||
      typeof row.count !== "bigint" ||
      typeof row.annualMinor !== "bigint" ||
      row.count < BigInt(0) ||
      row.annualMinor < BigInt(0)
    ) {
      throw new Error("Invalid recurring estimate aggregate.");
    }
    seen.add(row.code);
    plan.count = row.count;
    plan.annualMinor = row.annualMinor;
  }
  const annualMinor = plans.reduce(
    (sum, plan) => sum + plan.annualMinor,
    BigInt(0),
  );
  // Round the aggregate monthly equivalent once, to the nearest paise.
  const monthlyMinor = (annualMinor + BigInt(6)) / BigInt(12);
  return { plans, annualMinor, monthlyMinor };
}

// Conservative run rate from current stored subscription and payment evidence.
// It is not provider-reconciled or a forecast of actual future cash receipts.
export async function readRecurringEstimates(
  db: Pick<PrismaClient, "$queryRaw">,
  asOf = new Date(),
) {
  if (!Number.isFinite(asOf.getTime())) {
    throw new Error("Invalid estimate date.");
  }
  const rows = await db.$queryRaw<EstimateRow[]>`
    SELECT plan.code AS code,
           count(*) AS count,
           sum(
             CASE WHEN plan.interval = 'MONTH'
                  THEN plan."amountMinor"::bigint * 12
                  ELSE plan."amountMinor"::bigint END
           )::bigint AS "annualMinor"
    FROM public.clinics clinic
    JOIN LATERAL (
      SELECT subscription.*
      FROM public.clinic_subscriptions subscription
      WHERE subscription."clinicId" = clinic.id
      ORDER BY subscription."createdAt" DESC, subscription.id DESC
      LIMIT 1
    ) current_subscription ON true
    JOIN public.billing_plan_versions plan
      ON plan.id = current_subscription."planVersionId"
    WHERE current_subscription.status = 'ACTIVE'
      AND current_subscription."providerSubscriptionId" IS NOT NULL
      AND NOT current_subscription."cancelAtPeriodEnd"
      AND current_subscription."cancelledAt" IS NULL
      AND current_subscription."currentPeriodStart" <= ${asOf}
      AND current_subscription."currentPeriodEnd" > ${asOf}
      AND plan.currency = 'INR'
      AND plan."amountMinor" > 0
      AND plan."intervalCount" = 1
      AND (
        (plan.interval = 'MONTH' AND plan.code IN (
          'STARTER_MONTHLY', 'PROFESSIONAL_MONTHLY', 'CLINIC_PLUS_MONTHLY'
        ))
        OR (plan.interval = 'YEAR' AND plan.code IN (
          'STARTER_ANNUAL', 'PROFESSIONAL_ANNUAL', 'CLINIC_PLUS_ANNUAL'
        ))
      )
      AND EXISTS (
        SELECT 1
        FROM public.billing_payments payment
        WHERE payment."subscriptionId" = current_subscription.id
          AND payment."clinicId" = clinic.id
          AND payment.status = 'SUCCEEDED'
          AND payment.currency = 'INR'
          AND payment."amountMinor" = plan."amountMinor"
          AND payment."paidAt" >= current_subscription."currentPeriodStart"
          AND payment."paidAt" <= ${asOf}
          AND payment."paidAt" < current_subscription."currentPeriodEnd"
      )
    GROUP BY plan.code
  `;
  return summarizeRecurringEstimates(rows);
}
