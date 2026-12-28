import type { Prisma } from "@prisma/client";
import type { VerifiedClinicMembership } from "@/features/auth/lib/authorization";
import { canUsePaidEntitlements } from "./billing-validation";
import { remainingTrialDays } from "./trial-window";
import { readClinicSubscriptionAccess } from "./subscription-access";

type AccessReader = Pick<
  Prisma.TransactionClient,
  "clinicSubscription" | "$queryRaw"
>;

// Only for read-only patient portability. The caller must first validate a
// current active owner membership and enforce the clinic suspension gate.
export async function canReadPatientArchive(
  db: AccessReader,
  membership: VerifiedClinicMembership,
  now = new Date(),
) {
  if (membership.role !== "OWNER") return false;
  if (
    canUsePaidEntitlements(
      await readClinicSubscriptionAccess(db, membership.clinicId),
      now,
    )
  )
    return true;
  // Later checkouts may supersede the expired trial. Validate the original
  // card-free window without reviving any paid entitlement.
  const previous = await db.clinicSubscription.findFirst({
    where: {
      clinicId: membership.clinicId,
      providerSubscriptionId: null,
      status: { in: ["TRIALING", "EXPIRED"] },
      trialStartedAt: { not: null },
      trialEndsAt: { lte: now },
    },
    select: {
      trialStartedAt: true,
      trialEndsAt: true,
      providerSubscriptionId: true,
    },
  });
  return Boolean(
    previous?.trialStartedAt &&
    previous.trialEndsAt &&
    previous.trialEndsAt <= now &&
    previous.providerSubscriptionId === null &&
    remainingTrialDays(
      { ...previous, status: "TRIALING" },
      previous.trialStartedAt,
    ) === 7,
  );
}
