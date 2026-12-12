import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { isStagingBillingTarget } from "./staging-webhook-target";

const terminalReservation = z.object({
  id: z.string(),
  plan_id: z.string(),
  status: z.enum(["expired", "cancelled"]),
  paid_count: z.literal(0),
  quantity: z.literal(1),
  notes: z.object({
    clinic_id: z.string(),
    local_subscription_id: z.string(),
    plan_code: z.string(),
    plan_version: z.string(),
  }),
});

// Explicit owner refresh only. Never create a new provider subscription,
// delete a trial claim, synthesize an event or update a paid subscription.
export async function reconcileExpiredStagingCheckout(
  db: Pick<Prisma.TransactionClient, "clinicSubscription">,
  clinicId: string,
  ownerId: string,
  lookup: (id: string) => Promise<unknown>,
) {
  if (
    process.env.DENTALFLOW_AUTOPAY_TRIALS_ENABLED !== "true" ||
    !isStagingBillingTarget(process.env)
  )
    return false;

  const clinic = {
    memberships: {
      some: {
        userId: ownerId,
        role: "OWNER" as const,
        active: true,
        revokedAt: null,
      },
    },
  };
  const row = await db.clinicSubscription.findFirst({
    where: { clinicId, clinic },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: { planVersion: true },
  });
  if (
    !row ||
    row.status !== "CHECKOUT_PENDING" ||
    !row.checkoutExpiresAt ||
    row.checkoutExpiresAt > new Date() ||
    !row.providerSubscriptionId ||
    !/^sub_[A-Za-z0-9]+$/.test(row.providerSubscriptionId) ||
    !row.providerCheckoutAttemptedAt ||
    !row.planVersion.providerPlanId ||
    row.trialStartedAt ||
    row.cancelAtPeriodEnd ||
    row.lastProviderEventCreatedAt
  )
    return false;

  const parsed = terminalReservation.safeParse(
    await lookup(row.providerSubscriptionId),
  );
  if (!parsed.success) return false;
  const remote = parsed.data;
  if (
    remote.id !== row.providerSubscriptionId ||
    remote.plan_id !== row.planVersion.providerPlanId ||
    remote.notes.clinic_id !== clinicId ||
    remote.notes.local_subscription_id !== row.id ||
    remote.notes.plan_code !== row.planVersion.code ||
    remote.notes.plan_version !== String(row.planVersion.version)
  )
    return false;

  // Recheck the owner, exact reservation and absence of payments after the
  // remote read. A changed row or concurrent webhook must win.
  const result = await db.clinicSubscription.updateMany({
    where: {
      id: row.id,
      clinicId,
      clinic,
      updatedAt: row.updatedAt,
      status: "CHECKOUT_PENDING",
      providerSubscriptionId: remote.id,
      providerCheckoutAttemptedAt: row.providerCheckoutAttemptedAt,
      planVersionId: row.planVersion.id,
      checkoutExpiresAt: row.checkoutExpiresAt,
      trialStartedAt: null,
      cancelAtPeriodEnd: false,
      lastProviderEventCreatedAt: null,
      payments: { none: {} },
    },
    data: {
      status: remote.status === "cancelled" ? "CANCELLED" : "EXPIRED",
      checkoutUrl: null,
    },
  });
  return result.count === 1;
}
