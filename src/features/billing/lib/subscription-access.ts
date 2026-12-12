import type { Prisma } from "@prisma/client";
import { cache } from "react";

type SchemaReader = Pick<Prisma.TransactionClient, "$queryRaw">;

// The app can roll out before the separately approved checkout migration.
// Check metadata before selecting the field: a missing-column error would
// abort the surrounding transaction. React only memoizes within a render.
export const hasCheckoutTracking = cache(async (db: SchemaReader) => {
  const [column] = await db.$queryRaw<{ available: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM pg_catalog.pg_attribute
      WHERE attrelid = pg_catalog.to_regclass('public.clinic_subscriptions')
        AND attname = 'providerCheckoutAttemptedAt'
        AND attnum > 0 AND NOT attisdropped
    ) AS available
  `;
  return column?.available === true;
});

export async function subscriptionAccessFields(db: SchemaReader) {
  return {
    status: true,
    currentPeriodEnd: true,
    trialEndsAt: true,
    trialStartedAt: true,
    providerSubscriptionId: true,
    checkoutExpiresAt: true,
    // An omitted timestamp never qualifies a provider trial for access.
    providerCheckoutAttemptedAt: await hasCheckoutTracking(db),
    payments: {
      where: { status: "SUCCEEDED" },
      take: 1,
      select: { id: true },
    },
    graceUntil: true,
  } as const;
}

export const readClinicSubscriptionAccess = cache(
  async (
    db: SchemaReader & Pick<Prisma.TransactionClient, "clinicSubscription">,
    clinicId: string,
  ) =>
    db.clinicSubscription.findFirst({
      where: { clinicId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: await subscriptionAccessFields(db),
    }),
);
