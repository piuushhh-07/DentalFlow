import type { PrismaClient } from "@prisma/client";

const DAY_MS = 24 * 60 * 60 * 1000;

type LifecycleRow = {
  matured: bigint;
  converted: bigint;
  paidCancelledClinics: bigint;
};

export function lifecycleWindow(asOf: Date) {
  if (!Number.isFinite(asOf.getTime())) {
    throw new Error("Invalid lifecycle report date.");
  }
  const cohortStart = new Date(+asOf - 37 * DAY_MS);
  if (!Number.isFinite(cohortStart.getTime())) {
    throw new Error("Invalid lifecycle report date.");
  }
  return {
    cohortStart,
    cohortEnd: new Date(+asOf - 7 * DAY_MS),
    cancellationStart: new Date(+asOf - 30 * DAY_MS),
  };
}

export function summarizeLifecycle(row: LifecycleRow) {
  const values = [row.matured, row.converted, row.paidCancelledClinics];
  if (
    values.some((value) => typeof value !== "bigint" || value < BigInt(0)) ||
    row.converted > row.matured
  ) {
    throw new Error("Invalid lifecycle aggregate.");
  }
  const percentTenths =
    row.matured === BigInt(0)
      ? null
      : (row.converted * BigInt(1000) + row.matured / BigInt(2)) / row.matured;
  const conversion = percentTenths === null ? null : Number(percentTenths) / 10;
  return { ...row, conversion };
}

// Aggregate retained trial claims and payment records, never raw consent or IDs.
// Historical deletions and synthetic data may affect the result.
export async function readLifecycleAnalytics(
  db: Pick<PrismaClient, "$queryRaw">,
  asOf = new Date(),
) {
  const { cohortStart, cohortEnd, cancellationStart } = lifecycleWindow(asOf);
  const rows = await db.$queryRaw<LifecycleRow[]>`
    WITH cohort AS (
      SELECT subscription.id, subscription."clinicId",
             subscription."trialEndsAt", claim.consent
      FROM public.billing_trial_claims claim
      JOIN public.clinic_subscriptions subscription
        ON subscription."clinicId" = claim."clinicId"
       AND subscription.id::text = claim.consent->>'subscriptionId'
      WHERE claim.consent->>'termsVersion' = 'autopay-v1'
        AND claim.consent->>'accepted' = 'true'
        AND claim.consent->>'currency' = 'INR'
        AND subscription."trialStartedAt" IS NOT NULL
        AND subscription."trialStartedAt" < subscription."trialEndsAt"
        AND subscription."providerSubscriptionId" IS NOT NULL
        AND subscription."trialEndsAt" >= ${cohortStart}
        AND subscription."trialEndsAt" < ${cohortEnd}
    )
    SELECT
      (SELECT count(*) FROM cohort) AS matured,
      (SELECT count(*) FROM cohort
       WHERE EXISTS (
         SELECT 1 FROM public.billing_payments payment
         WHERE payment."subscriptionId" = cohort.id
           AND payment."clinicId" = cohort."clinicId"
           AND payment.status = 'SUCCEEDED'
           AND payment.currency = 'INR'
           AND payment."amountMinor" > 0
           AND payment."amountMinor"::text = cohort.consent->>'amountMinor'
           AND payment."paidAt" >= cohort."trialEndsAt"
           AND payment."paidAt" < cohort."trialEndsAt" + interval '7 days'
       )) AS converted,
      (SELECT count(DISTINCT subscription."clinicId")
       FROM public.clinic_subscriptions subscription
       WHERE subscription."cancelledAt" >= ${cancellationStart}
         AND subscription."cancelledAt" < ${asOf}
         AND subscription.status = 'CANCELLED'
         AND EXISTS (
           SELECT 1 FROM public.billing_payments payment
           WHERE payment."subscriptionId" = subscription.id
             AND payment."clinicId" = subscription."clinicId"
             AND payment.status = 'SUCCEEDED'
             AND payment.currency = 'INR'
             AND payment."amountMinor" > 0
             AND payment."paidAt" < subscription."cancelledAt"
         )) AS "paidCancelledClinics"
  `;
  if (rows.length !== 1 || !rows[0]) {
    throw new Error("Invalid lifecycle aggregate row.");
  }
  return summarizeLifecycle(rows[0]);
}
