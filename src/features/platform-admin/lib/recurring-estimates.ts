import type { PrismaClient } from "@prisma/client";

import { DENTALFLOW_COMMERCIAL_PLANS } from "@/features/billing/lib/billing-commercial-plans";

type EstimateRow = {
  code: string;
  scheduled: boolean;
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
  let scheduledCount = BigInt(0);
  let scheduledAnnualMinor = BigInt(0);
  const seen = new Set<string>();
  for (const row of rows) {
    const plan = plans.find((entry) => entry.code === row.code);
    const key = row.code + ":" + row.scheduled;
    if (
      !plan ||
      typeof row.scheduled !== "boolean" ||
      seen.has(key) ||
      typeof row.count !== "bigint" ||
      typeof row.annualMinor !== "bigint" ||
      row.count <= BigInt(0) ||
      row.annualMinor < row.count ||
      (plan.interval === "MONTH" &&
        (row.annualMinor % BigInt(12) !== BigInt(0) ||
          row.annualMinor / BigInt(12) < row.count))
    ) {
      throw new Error("Invalid recurring estimate aggregate.");
    }
    seen.add(key);
    if (row.scheduled) {
      scheduledCount += row.count;
      scheduledAnnualMinor += row.annualMinor;
      continue;
    }
    plan.count = row.count;
    plan.annualMinor = row.annualMinor;
  }
  const annualMinor = plans.reduce(
    (sum, plan) => sum + plan.annualMinor,
    BigInt(0),
  );
  // Round the aggregate monthly equivalent once, to the nearest paise.
  const monthlyMinor = (annualMinor + BigInt(6)) / BigInt(12);
  const count = plans.reduce((sum, plan) => sum + plan.count, BigInt(0));
  return {
    plans,
    count,
    annualMinor,
    monthlyMinor,
    scheduledCount,
    scheduledAnnualMinor,
  };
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
           (current_subscription."cancelAtPeriodEnd" OR current_subscription.status = 'CANCEL_AT_PERIOD_END') AS scheduled,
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
    WHERE current_subscription.status IN ('ACTIVE', 'CANCEL_AT_PERIOD_END')
      AND current_subscription."providerSubscriptionId" IS NOT NULL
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
          AND (
            payment."amountMinor" = plan."amountMinor"
            OR EXISTS (
              SELECT 1
              FROM public.platform_coupon_redemptions redemption
              JOIN public.platform_coupons coupon
                ON coupon.code = redemption."couponCode"
                AND coupon.version = redemption."couponVersion"
              WHERE redemption."clinicId" = clinic.id
                AND redemption."subscriptionId" = current_subscription.id
                AND redemption.status = 'REDEEMED'
                AND redemption."redeemedAt" <= ${asOf}
                AND redemption."planCode" = plan.code
                AND plan.code = ANY(coupon."planCodes")
                AND coupon.state = 'ACTIVE'
                AND coupon.percent = redemption.percent
                AND coupon."startsAt" = redemption."startsAt"
                AND coupon."endsAt" = redemption."endsAt"
                AND coupon."providerOfferId" = redemption."providerOfferId"
                AND coupon."discountDurationCycles" = redemption."discountDurationCycles"
                AND redemption."originalMinor" = plan."amountMinor"
                AND redemption."discountDurationCycles" = 1
                AND redemption."expectedMinor" = payment."amountMinor"
                AND redemption."expectedMinor" > 0
                AND redemption."discountMinor" > 0
                AND redemption."originalMinor" - redemption."discountMinor" =
                    redemption."expectedMinor"
                AND redemption."discountMinor" =
                    (redemption."originalMinor"::bigint * redemption.percent / 100)
                -- Only the first cleared payment is eligible for a one-cycle
                -- discount. Any other succeeded payment at the same or earlier
                -- timestamp makes the discounted record ambiguous.
                AND NOT EXISTS (
                  SELECT 1 FROM public.billing_payments earlier
                  WHERE earlier."clinicId" = clinic.id
                    AND earlier."subscriptionId" = current_subscription.id
                    AND earlier.id <> payment.id
                    AND earlier.status = 'SUCCEEDED'
                    AND (earlier."paidAt" IS NULL OR earlier."paidAt" <= payment."paidAt")
                )
                AND NOT EXISTS (
                  SELECT 1 FROM public.platform_coupon_redemptions competing
                  WHERE competing."clinicId" = clinic.id
                    AND competing."subscriptionId" = current_subscription.id
                    AND competing.id <> redemption.id
                    AND competing.status = 'REDEEMED'
                )
            )
          )
          AND payment."paidAt" >= current_subscription."currentPeriodStart"
          AND payment."paidAt" <= ${asOf}
          AND payment."paidAt" < current_subscription."currentPeriodEnd"
      )
    GROUP BY plan.code, scheduled
  `;
  return summarizeRecurringEstimates(rows);
}
