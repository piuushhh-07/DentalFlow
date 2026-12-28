import "server-only";

import { BillingSubscriptionStatus, Prisma } from "@prisma/client";

import {
  authorizeClinicRole,
  type VerifiedClinicMembership,
} from "@/features/auth/lib/authorization";
import { hasCheckoutTracking } from "./subscription-access";
import { DENTALFLOW_COMMERCIAL_PLANS } from "./billing-commercial-plans";
import { shouldCancelTrialImmediately, TRIAL_DURATION } from "./trial-window";
import {
  matchesTrialConsent,
  storedTrialConsentSchema,
  type TrialConsent,
} from "./trial-consent";
import { isStagingBillingTarget } from "./staging-webhook-target";
import { matchesCouponCheckoutBinding } from "./coupon-checkout-binding";
import { prisma } from "@/lib/db/prisma";
import {
  canReplaceExpiredBillingGrace,
  hasBillingGracePeriodExpired,
} from "@/features/billing/lib/billing-validation";
import {
  canScheduleRazorpayPlanChange,
  cancelRazorpaySubscription,
  createRazorpaySubscription,
  findRazorpaySubscriptionByLocalId,
  fetchRazorpayTestOffer,
  RazorpayRequestError,
  scheduleRazorpayPlanChange,
} from "@/features/billing/lib/razorpay-client";
import {
  couponRedemptionKey,
  finalizePlatformCoupon,
  releasePlatformCoupon,
  reservePlatformCoupon,
} from "@/features/platform-admin/lib/coupon-drafts";

export class BillingPlanUnavailableError extends Error {}
export class BillingSubscriptionAlreadyExistsError extends Error {}
export class BillingCheckoutUnavailableError extends Error {}
export class BillingCheckoutConflictError extends Error {}
export class BillingSubscriptionNotFoundError extends Error {}
export class BillingPlanChangeUnavailableError extends Error {}
export class BillingPlanChangeAlreadyScheduledError extends Error {}

const CURRENT_STATUSES = [
  BillingSubscriptionStatus.CHECKOUT_PENDING,
  BillingSubscriptionStatus.TRIALING,
  BillingSubscriptionStatus.ACTIVE,
  BillingSubscriptionStatus.PAST_DUE,
  BillingSubscriptionStatus.GRACE_PERIOD,
  BillingSubscriptionStatus.CANCEL_AT_PERIOD_END,
  BillingSubscriptionStatus.PAUSED,
] as const;

export class BillingTrialUnavailableError extends Error {}

export function isAutoPayTrialEnabled() {
  return (
    process.env.DENTALFLOW_AUTOPAY_TRIALS_ENABLED === "true" &&
    isStagingBillingTarget(process.env)
  );
}

export async function canOfferClinicTrial(ownerId: string, clinicId: string) {
  try {
    return !(await prisma.billingTrialClaim.findFirst({
      where: { OR: [{ ownerId }, { clinicId }] },
      select: { ownerId: true },
    }));
  } catch (error) {
    // Paid billing stays available while the additive migration awaits rollout.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2021"
    )
      return false;
    throw error;
  }
}

export async function startClinicTrial(
  ownerId: string,
  clinicId: string,
  code: string,
) {
  return prisma.$transaction((tx) =>
    startClinicTrialInTransaction(tx, ownerId, clinicId, code),
  );
}

// Clinic creation and its one-time claim must succeed or roll back together.
export async function startClinicTrialInTransaction(
  tx: Prisma.TransactionClient,
  ownerId: string,
  clinicId: string,
  code: string,
) {
  const plan = DENTALFLOW_COMMERCIAL_PLANS.find((entry) => entry.code === code);
  if (!plan) throw new BillingTrialUnavailableError();
  const lockKey = `clinic-billing-checkout:${clinicId}`;
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0)) IS NULL`;
  const owner = await tx.clinicMembership.findFirst({
    where: {
      clinicId,
      userId: ownerId,
      role: "OWNER",
      active: true,
      revokedAt: null,
    },
    select: { id: true },
  });
  if (
    !owner ||
    (await tx.clinicSubscription.findFirst({
      where: { clinicId },
      select: { id: true },
    }))
  )
    throw new BillingTrialUnavailableError();
  const claim = await tx.billingTrialClaim.createMany({
    data: [{ ownerId, clinicId }],
    skipDuplicates: true,
  });
  if (claim.count !== 1) throw new BillingTrialUnavailableError();
  // Trial snapshots are independent of Razorpay configuration and paid versions.
  const trialCode = `TRIAL_${plan.code}`;
  const saleVersion = await tx.billingPlanVersion.findFirst({
    where: {
      code: plan.code,
      availableForSale: true,
      providerPlanId: { not: null },
    },
    orderBy: { version: "desc" },
    select: { id: true },
  });
  const version =
    saleVersion ??
    (await tx.billingPlanVersion.upsert({
      where: { code_version: { code: trialCode, version: 1 } },
      create: {
        code: trialCode,
        version: 1,
        displayName: plan.displayName,
        description: plan.description,
        amountMinor: plan.amountMinor,
        interval: plan.interval,
        totalBillingCycles: plan.totalBillingCycles,
        entitlements: plan.entitlements,
        trialDays: 7,
      },
      update: {},
      select: { id: true },
    }));
  const now = new Date();
  await tx.clinicSubscription.create({
    data: {
      clinicId,
      planVersionId: version.id,
      status: "TRIALING",
      trialStartedAt: now,
      trialEndsAt: new Date(now.getTime() + TRIAL_DURATION),
    },
    select: { id: true },
  });
}

export async function listAvailableBillingPlans() {
  const plans = await prisma.billingPlanVersion.findMany({
    where: {
      availableForSale: true,
      providerPlanId: { not: null },
    },
    orderBy: [{ code: "asc" }, { version: "desc" }],
    select: {
      id: true,
      code: true,
      version: true,
      displayName: true,
      description: true,
      currency: true,
      amountMinor: true,
      interval: true,
      intervalCount: true,
      entitlements: true,
    },
  });

  const latestByCode = new Set<string>();
  return plans.filter((plan) => {
    if (latestByCode.has(plan.code)) return false;
    latestByCode.add(plan.code);
    return true;
  });
}

export function isCheckoutAvailable() {
  return hasCheckoutTracking(prisma);
}

export async function getClinicBillingPortalData(
  membership: VerifiedClinicMembership,
) {
  const { clinicId, userId } = authorizeClinicRole(membership, ["OWNER"]);
  return prisma.clinicSubscription.findFirst({
    where: {
      clinicId,
      clinic: {
        memberships: {
          some: { userId, role: "OWNER", active: true, revokedAt: null },
        },
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      clinicId: true,
      status: true,
      providerSubscriptionId: true,
      checkoutUrl: true,
      checkoutExpiresAt: true,
      providerCheckoutAttemptedAt: await isCheckoutAvailable(),
      trialStartedAt: true,
      trialEndsAt: true,
      currentPeriodStart: true,
      currentPeriodEnd: true,
      graceUntil: true,
      cancelAtPeriodEnd: true,
      pendingPlanChangeAt: true,
      pendingPlanVersion: { select: { displayName: true } },
      createdAt: true,
      planVersion: {
        select: {
          id: true,
          displayName: true,
          code: true,
          version: true,
          currency: true,
          amountMinor: true,
          interval: true,
          intervalCount: true,
          entitlements: true,
        },
      },
      payments: {
        where: { clinicId },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          amountMinor: true,
          currency: true,
          status: true,
          paidAt: true,
          createdAt: true,
        },
      },
    },
  });
}

export async function startClinicSubscriptionCheckout(
  clinicId: string,
  planVersionId: string,
  trial?: { ownerId: string; consent: TrialConsent },
  coupon?: { code: string; ownerId: string },
): Promise<{ checkoutUrl: string }> {
  const now = new Date();
  if (trial && !isAutoPayTrialEnabled()) {
    throw new BillingTrialUnavailableError();
  }
  if (!(await isCheckoutAvailable()))
    throw new BillingCheckoutUnavailableError();
  const plan = await prisma.billingPlanVersion.findFirst({
    where: {
      id: planVersionId,
      availableForSale: true,
      providerPlanId: { not: null },
    },
    select: {
      id: true,
      code: true,
      version: true,
      providerPlanId: true,
      totalBillingCycles: true,
      trialDays: true,
      amountMinor: true,
      currency: true,
      interval: true,
      intervalCount: true,
    },
  });
  if (!plan?.providerPlanId) throw new BillingPlanUnavailableError();

  if (
    trial &&
    (!matchesTrialConsent(trial.consent, plan, now) ||
      !DENTALFLOW_COMMERCIAL_PLANS.some(
        (entry) =>
          entry.code === plan.code &&
          entry.amountMinor === plan.amountMinor &&
          entry.interval === plan.interval &&
          entry.intervalCount === plan.intervalCount,
      ))
  ) {
    throw new BillingTrialUnavailableError();
  }

  const stagingCouponTarget = isStagingBillingTarget(process.env);
  let couponOfferId: string | undefined;
  if (coupon) {
    if (trial) {
      throw new BillingTrialUnavailableError();
    }
    if (
      !stagingCouponTarget ||
      !process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_")
    ) {
      throw new BillingCheckoutUnavailableError();
    }
    const activeCoupon = await prisma.platformCoupon.findFirst({
      where: { code: coupon.code.trim().toUpperCase() },
      orderBy: { version: "desc" },
      select: {
        providerOfferId: true,
        planCodes: true,
        percent: true,
        state: true,
        startsAt: true,
        endsAt: true,
      },
    });
    if (
      !activeCoupon ||
      activeCoupon.state !== "ACTIVE" ||
      activeCoupon.startsAt > now ||
      activeCoupon.endsAt <= now ||
      activeCoupon.providerOfferId === "" ||
      !activeCoupon.planCodes.includes(plan.code)
    ) {
      throw new BillingPlanUnavailableError();
    }
    const providerOffer = await fetchRazorpayTestOffer(
      activeCoupon.providerOfferId,
    );
    if (
      providerOffer.percentage == null ||
      Number(providerOffer.percentage) !== activeCoupon.percent
    ) {
      throw new BillingCheckoutUnavailableError();
    }
    couponOfferId = activeCoupon.providerOfferId;
  }

  const expectedBinding = (subscriptionId: string) =>
    coupon && couponOfferId
      ? {
          clinicId,
          couponCode: coupon.code.trim().toUpperCase(),
          ownerUserId: coupon.ownerId,
          planCode: plan.code,
          originalMinor: plan.amountMinor,
          providerOfferId: couponOfferId,
          redemptionKey: couponRedemptionKey(
            clinicId,
            subscriptionId,
            coupon.code,
          ),
        }
      : null;

  async function verifyBinding(
    transaction: Prisma.TransactionClient,
    subscriptionId: string,
    checkoutLinked: boolean,
  ) {
    if (!stagingCouponTarget) return;
    const bindings = await transaction.platformCouponRedemption.findMany({
      // Read all bindings for this subscription to detect a foreign-clinic
      // row rather than silently hiding it behind a tenant filter.
      where: { subscriptionId },
      take: 2,
      select: {
        clinicId: true,
        couponCode: true,
        ownerUserId: true,
        planCode: true,
        originalMinor: true,
        providerOfferId: true,
        redemptionKey: true,
        status: true,
      },
    });
    if (
      !matchesCouponCheckoutBinding(
        bindings,
        expectedBinding(subscriptionId),
        checkoutLinked,
      )
    ) {
      throw new BillingCheckoutConflictError();
    }
  }

  let reservation: {
    subscriptionId: string | null;
    checkoutUrl: string | null;
    trialEndsAt: Date | null;
    checkoutExpiresAt: Date | null;
    providerAttempted: boolean;
    createdAt: Date;
  };

  try {
    reservation = await prisma.$transaction(async (transaction) => {
      const lockKey = `clinic-billing-checkout:${clinicId}`;
      await transaction.$queryRaw`
        SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0)) IS NULL
      `;

      if (trial) {
        const owner = await transaction.clinicMembership.findFirst({
          where: {
            clinicId,
            userId: trial.ownerId,
            role: "OWNER",
            active: true,
            revokedAt: null,
          },
          select: { id: true },
        });
        if (!owner) throw new BillingTrialUnavailableError();
      }

      if (coupon) {
        const owner = await transaction.clinicMembership.findFirst({
          where: {
            clinicId,
            userId: coupon.ownerId,
            role: "OWNER",
            active: true,
            revokedAt: null,
          },
          select: { id: true },
        });
        if (!owner) throw new BillingCheckoutConflictError();
      }

      const activeSubscription = await transaction.clinicSubscription.findFirst(
        {
          where: { clinicId, status: { in: [...CURRENT_STATUSES] } },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            planVersionId: true,
            status: true,
            checkoutUrl: true,
            checkoutExpiresAt: true,
            trialEndsAt: true,
            graceUntil: true,
            providerSubscriptionId: true,
            providerCheckoutAttemptedAt: true,
            createdAt: true,
          },
        },
      );
      const pendingCheckoutExpired =
        activeSubscription?.status ===
          BillingSubscriptionStatus.CHECKOUT_PENDING &&
        activeSubscription.checkoutExpiresAt !== null &&
        activeSubscription.checkoutExpiresAt <= new Date();
      const gracePeriodExpired = activeSubscription
        ? hasBillingGracePeriodExpired(
            {
              status: activeSubscription.status,
              graceUntil: activeSubscription.graceUntil,
            },
            now,
          )
        : false;

      if (
        activeSubscription?.status === "TRIALING" &&
        activeSubscription.providerSubscriptionId === null &&
        activeSubscription.trialEndsAt &&
        activeSubscription.trialEndsAt <= now
      ) {
        const expired = await transaction.clinicSubscription.updateMany({
          where: {
            id: activeSubscription.id,
            clinicId,
            status: "TRIALING",
            providerSubscriptionId: null,
          },
          data: { status: "EXPIRED" },
        });
        if (expired.count !== 1)
          throw new BillingSubscriptionAlreadyExistsError();
      } else if (gracePeriodExpired && activeSubscription) {
        // Access expiry does not cancel a provider mandate. Keep the current
        // reservation until its provider confirms a terminal state.
        if (
          !canReplaceExpiredBillingGrace(
            {
              ...activeSubscription,
              checkoutUnsent:
                activeSubscription.providerSubscriptionId === null &&
                activeSubscription.providerCheckoutAttemptedAt === null &&
                activeSubscription.checkoutUrl === null,
            },
            now,
          )
        ) {
          throw new BillingSubscriptionAlreadyExistsError();
        }
        const expired = await transaction.clinicSubscription.updateMany({
          where: {
            id: activeSubscription.id,
            clinicId,
            status: activeSubscription.status,
            graceUntil: { lte: now },
            providerSubscriptionId: null,
            providerCheckoutAttemptedAt: null,
            checkoutUrl: null,
          },
          data: { status: BillingSubscriptionStatus.EXPIRED },
        });
        if (expired.count !== 1) {
          // A successful payment webhook may have recovered the subscription
          // while checkout was being prepared. Never create a second active one.
          throw new BillingSubscriptionAlreadyExistsError();
        }
      } else if (pendingCheckoutExpired && activeSubscription) {
        // Only an unsent reservation is safe to replace. A delayed provider
        // response or webhook can still arrive after the browser deadline.
        if (
          activeSubscription.providerCheckoutAttemptedAt !== null ||
          activeSubscription.providerSubscriptionId !== null ||
          activeSubscription.checkoutUrl !== null
        )
          throw new BillingCheckoutConflictError();
        if (stagingCouponTarget) {
          const reservedCoupons =
            await transaction.platformCouponRedemption.count({
              where: {
                subscriptionId: activeSubscription.id,
                clinicId,
                status: "RESERVED",
              },
            });
          if (reservedCoupons > 0) throw new BillingCheckoutConflictError();
        }
        const expired = await transaction.clinicSubscription.updateMany({
          where: {
            id: activeSubscription.id,
            clinicId,
            status: BillingSubscriptionStatus.CHECKOUT_PENDING,
            checkoutExpiresAt: activeSubscription.checkoutExpiresAt,
            providerCheckoutAttemptedAt: null,
            providerSubscriptionId: null,
            checkoutUrl: null,
          },
          data: { status: BillingSubscriptionStatus.FAILED },
        });
        if (expired.count !== 1) throw new BillingCheckoutConflictError();
      } else if (
        activeSubscription?.status ===
          BillingSubscriptionStatus.CHECKOUT_PENDING &&
        activeSubscription.planVersionId === plan.id
      ) {
        if (Boolean(activeSubscription.trialEndsAt) !== Boolean(trial)) {
          throw new BillingCheckoutConflictError();
        }
        if (trial) {
          const claim = await transaction.billingTrialClaim.findUnique({
            where: { ownerId: trial.ownerId },
            select: { clinicId: true, consent: true },
          });
          const stored = storedTrialConsentSchema.safeParse(claim?.consent);
          if (
            claim?.clinicId !== clinicId ||
            !stored.success ||
            stored.data.subscriptionId !== activeSubscription.id ||
            !matchesTrialConsent(stored.data, plan, now) ||
            stored.data.checkoutExpiresAt !== trial.consent.checkoutExpiresAt ||
            +activeSubscription.checkoutExpiresAt! !==
              trial.consent.checkoutExpiresAt ||
            +activeSubscription.trialEndsAt! !== trial.consent.firstChargeAt
          ) {
            throw new BillingCheckoutConflictError();
          }
        }
        await verifyBinding(
          transaction,
          activeSubscription.id,
          Boolean(activeSubscription.checkoutUrl),
        );
        if (activeSubscription.checkoutUrl) {
          return {
            subscriptionId: null,
            checkoutUrl: activeSubscription.checkoutUrl,
            trialEndsAt: activeSubscription.trialEndsAt ?? null,
            checkoutExpiresAt: activeSubscription.checkoutExpiresAt,
            providerAttempted: false,
            createdAt: activeSubscription.createdAt,
          };
        }
        // Reuse the same local checkout. Once a provider create attempt has
        // started, retries may only reconcile by local_subscription_id notes;
        // they must never issue a second create request.
        return {
          subscriptionId: activeSubscription.id,
          checkoutUrl: null,
          trialEndsAt: activeSubscription.trialEndsAt ?? null,
          checkoutExpiresAt: activeSubscription.checkoutExpiresAt,
          providerAttempted:
            activeSubscription.providerCheckoutAttemptedAt !== null ||
            activeSubscription.providerSubscriptionId !== null,
          createdAt: activeSubscription.createdAt,
        };
      } else if (activeSubscription) {
        throw new BillingSubscriptionAlreadyExistsError();
      }

      // New trials reserve their disclosed charge date before contacting Razorpay.
      if (
        trial &&
        (await transaction.clinicSubscription.findFirst({
          where: { clinicId },
          select: { id: true },
        }))
      ) {
        throw new BillingTrialUnavailableError();
      }
      const trialEndsAt = trial ? new Date(trial.consent.firstChargeAt) : null;
      const checkoutExpiresAt = trial
        ? new Date(trial.consent.checkoutExpiresAt)
        : new Date(now.getTime() + 24 * 60 * 60 * 1000);

      const created = await transaction.clinicSubscription.create({
        data: {
          clinicId,
          planVersionId: plan.id,
          status: BillingSubscriptionStatus.CHECKOUT_PENDING,
          trialStartedAt: null,
          trialEndsAt,
          checkoutExpiresAt,
        },
        select: { id: true, createdAt: true },
      });

      if (coupon) {
        const binding = expectedBinding(created.id);
        if (!binding) throw new BillingCheckoutConflictError();
        const result = await reservePlatformCoupon(
          transaction,
          {
            code: binding.couponCode,
            clinicId,
            ownerUserId: binding.ownerUserId,
            subscriptionId: created.id,
            redemptionKey: binding.redemptionKey,
            planCode: binding.planCode,
            originalMinor: binding.originalMinor,
          },
          now,
        );
        if (result !== "reserved") {
          throw new BillingCheckoutConflictError();
        }
        await verifyBinding(transaction, created.id, false);
      }

      if (trial) {
        const claim = await transaction.billingTrialClaim.createMany({
          data: [
            {
              ownerId: trial.ownerId,
              clinicId,
              consent: { ...trial.consent, subscriptionId: created.id },
            },
          ],
          skipDuplicates: true,
        });
        if (claim.count !== 1) throw new BillingTrialUnavailableError();
      }

      return {
        subscriptionId: created.id,
        checkoutUrl: null,
        trialEndsAt,
        checkoutExpiresAt,
        providerAttempted: false,
        createdAt: created.createdAt,
      };
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new BillingCheckoutConflictError();
    }
    throw error;
  }

  const ensureOpen = () => {
    if (
      reservation.checkoutExpiresAt &&
      reservation.checkoutExpiresAt <= new Date()
    ) {
      throw new BillingCheckoutConflictError();
    }
  };
  ensureOpen();
  if (reservation.checkoutUrl) {
    return { checkoutUrl: reservation.checkoutUrl };
  }
  if (!reservation.subscriptionId) {
    throw new BillingCheckoutConflictError();
  }
  const subscriptionId = reservation.subscriptionId;
  const trialEndsAt = reservation.trialEndsAt;
  const schedule = trialEndsAt
    ? { trialEndsAt, checkoutExpiresAt: reservation.checkoutExpiresAt }
    : {};
  const redemptionKey = expectedBinding(subscriptionId)?.redemptionKey ?? null;

  let ownsProviderAttempt = false;
  if (!reservation.providerAttempted) {
    const claimed = await prisma.clinicSubscription.updateMany({
      where: {
        id: subscriptionId,
        clinicId,
        status: BillingSubscriptionStatus.CHECKOUT_PENDING,
        providerCheckoutAttemptedAt: null,
        providerSubscriptionId: null,
        checkoutExpiresAt: { gt: new Date() },
      },
      data: { providerCheckoutAttemptedAt: new Date() },
    });
    ownsProviderAttempt = claimed.count === 1;
  }

  try {
    const providerSubscription = ownsProviderAttempt
      ? await createRazorpaySubscription({
          planId: plan.providerPlanId,
          totalBillingCycles: plan.totalBillingCycles,
          trialEndsAt,
          ...schedule,
          localSubscriptionId: subscriptionId,
          clinicId,
          planCode: plan.code,
          planVersion: plan.version,
          offerId: couponOfferId,
        })
      : await findRazorpaySubscriptionByLocalId({
          localSubscriptionId: subscriptionId,
          planId: plan.providerPlanId,
          createdAt: reservation.createdAt,
          offerId: couponOfferId,
          ...schedule,
        });

    if (!providerSubscription) {
      // A missing list result is not proof that a timed-out create failed.
      // Keep the reservation and attempt marker so a later retry can reconcile.
      throw new BillingCheckoutConflictError();
    }

    await prisma.$transaction(async (transaction) => {
      const updated = await transaction.clinicSubscription.updateMany({
        where: {
          id: subscriptionId,
          clinicId,
          status: BillingSubscriptionStatus.CHECKOUT_PENDING,
          providerCheckoutAttemptedAt: { not: null },
          // Concurrent recovery may have linked the provider first. Never
          // replace a different provider identity or its accepted checkout.
          OR: [
            { providerSubscriptionId: null },
            {
              providerSubscriptionId:
                providerSubscription.providerSubscriptionId,
              OR: [
                { checkoutUrl: null },
                { checkoutUrl: providerSubscription.checkoutUrl },
              ],
            },
          ],
        },
        data: {
          providerSubscriptionId: providerSubscription.providerSubscriptionId,
          providerCustomerId: providerSubscription.providerCustomerId,
          checkoutUrl: providerSubscription.checkoutUrl,
          currentPeriodStart: providerSubscription.currentPeriodStart,
          currentPeriodEnd: providerSubscription.currentPeriodEnd,
        },
      });
      if (updated.count !== 1) {
        throw new BillingCheckoutConflictError();
      }

      // Match the rejection path's lock order: subscription before redemption.
      // Both writes still commit or roll back together.
      if (coupon && redemptionKey) {
        const finalized = await finalizePlatformCoupon(
          transaction,
          redemptionKey,
          subscriptionId,
          now,
        );
        if (finalized !== "redeemed" && finalized !== "already-redeemed") {
          throw new BillingCheckoutConflictError();
        }
      }
    });
    // Keep the provider reference for reconciliation even if the response
    // crossed the deadline, but never return a stale URL.
    ensureOpen();
    return { checkoutUrl: providerSubscription.checkoutUrl };
  } catch (error) {
    if (
      ownsProviderAttempt &&
      error instanceof RazorpayRequestError &&
      !error.ambiguous
    ) {
      // A definitive provider rejection means no subscription was created.
      // Ambiguous network/5xx/timeout outcomes remain pending for reconciliation.
      await prisma.$transaction(async (transaction) => {
        const failed = await transaction.clinicSubscription.updateMany({
          where: {
            id: subscriptionId,
            clinicId,
            status: BillingSubscriptionStatus.CHECKOUT_PENDING,
            providerCheckoutAttemptedAt: { not: null },
            providerSubscriptionId: null,
          },
          data: { status: BillingSubscriptionStatus.FAILED },
        });
        if (failed.count === 1 && coupon && redemptionKey) {
          await releasePlatformCoupon(transaction, redemptionKey);
        }
      });
    }
    throw error;
  }
}

export async function scheduleClinicPlanChange(
  clinicId: string,
  targetPlanVersionId: string,
): Promise<{ effectiveAt: Date }> {
  if (!(await isCheckoutAvailable()))
    throw new BillingPlanChangeUnavailableError();
  const targetPlan = await prisma.billingPlanVersion.findFirst({
    where: {
      id: targetPlanVersionId,
      availableForSale: true,
      providerPlanId: { not: null },
    },
    select: { id: true, providerPlanId: true },
  });
  if (!targetPlan?.providerPlanId)
    throw new BillingPlanChangeUnavailableError();

  const current = await prisma.clinicSubscription.findFirst({
    where: {
      clinicId,
      status: BillingSubscriptionStatus.ACTIVE,
      providerSubscriptionId: { not: null },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      planVersionId: true,
      planVersion: { select: { providerPlanId: true } },
      providerSubscriptionId: true,
      currentPeriodEnd: true,
      cancelAtPeriodEnd: true,
      pendingPlanVersionId: true,
    },
  });
  if (
    !current?.providerSubscriptionId ||
    !current.planVersion.providerPlanId ||
    !current.currentPeriodEnd ||
    current.currentPeriodEnd <= new Date() ||
    current.cancelAtPeriodEnd ||
    current.planVersionId === targetPlan.id ||
    current.planVersion.providerPlanId === targetPlan.providerPlanId
  )
    throw new BillingPlanChangeUnavailableError();
  if (current.pendingPlanVersionId)
    throw new BillingPlanChangeAlreadyScheduledError();

  // A failed or ineligible GET must leave no pending change. Do the network
  // lookup outside the transaction, then reserve only the same paid period.
  const { providerSubscriptionId, currentPeriodEnd } = current;
  if (
    !(await canScheduleRazorpayPlanChange({
      providerSubscriptionId,
      currentPlanId: current.planVersion.providerPlanId,
      currentPeriodEnd,
    }))
  )
    throw new BillingPlanChangeUnavailableError();

  await prisma.$transaction(async (transaction) => {
    const lockKey = `clinic-billing-checkout:${clinicId}`;
    await transaction.$queryRaw`
      SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0)) IS NULL
    `;
    if (currentPeriodEnd <= new Date())
      throw new BillingPlanChangeUnavailableError();
    const reserved = await transaction.clinicSubscription.updateMany({
      where: {
        id: current.id,
        clinicId,
        status: BillingSubscriptionStatus.ACTIVE,
        planVersionId: current.planVersionId,
        providerSubscriptionId,
        currentPeriodEnd,
        cancelAtPeriodEnd: false,
        pendingPlanVersionId: null,
      },
      data: {
        pendingPlanVersionId: targetPlan.id,
        pendingPlanChangeAt: currentPeriodEnd,
      },
    });
    if (reserved.count !== 1) throw new BillingPlanChangeUnavailableError();
  });

  // Keep the reservation when the PATCH result is ambiguous; only a definitive
  // provider rejection is safe to release for a retry.
  try {
    await scheduleRazorpayPlanChange({
      providerSubscriptionId,
      planId: targetPlan.providerPlanId,
    });
  } catch (error) {
    if (error instanceof RazorpayRequestError && !error.ambiguous) {
      const released = await prisma.clinicSubscription.updateMany({
        where: {
          id: current.id,
          clinicId,
          status: BillingSubscriptionStatus.ACTIVE,
          providerSubscriptionId,
          currentPeriodEnd,
          pendingPlanVersionId: targetPlan.id,
          pendingPlanChangeAt: currentPeriodEnd,
        },
        data: {
          pendingPlanVersionId: null,
          pendingPlanChangeAt: null,
        },
      });
      if (released.count !== 1) throw new BillingCheckoutConflictError();
    }
    throw error;
  }
  return { effectiveAt: currentPeriodEnd };
}

export async function cancelClinicSubscriptionAtPeriodEnd(
  clinicId: string,
): Promise<"cancelled" | "scheduled"> {
  const subscription = await prisma.clinicSubscription.findFirst({
    where: {
      clinicId,
      status: { in: [...CURRENT_STATUSES] },
      providerSubscriptionId: { not: null },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      providerSubscriptionId: true,
      status: true,
      trialEndsAt: true,
      currentPeriodEnd: true,
      payments: {
        where: { status: "SUCCEEDED" },
        select: { id: true },
        take: 1,
      },
    },
  });
  if (!subscription?.providerSubscriptionId) {
    throw new BillingSubscriptionNotFoundError();
  }

  const immediate = shouldCancelTrialImmediately(subscription);
  const providerResult = await cancelRazorpaySubscription(
    subscription.providerSubscriptionId,
    !immediate,
    subscription.currentPeriodEnd,
  );
  if (providerResult.status === "unconfirmed") {
    throw new BillingCheckoutConflictError();
  }
  const where = {
    id: subscription.id,
    clinicId,
    status: { in: [...CURRENT_STATUSES] },
    providerSubscriptionId: subscription.providerSubscriptionId,
  };
  if (providerResult.status === "cancelled") {
    const updated = await prisma.clinicSubscription.updateMany({
      where,
      data: {
        status: BillingSubscriptionStatus.CANCELLED,
        cancelAtPeriodEnd: false,
        cancelledAt: new Date(),
      },
    });
    if (updated.count === 1) return "cancelled";
    const current = await prisma.clinicSubscription.findFirst({
      where: { id: subscription.id, clinicId },
      select: { status: true, providerSubscriptionId: true },
    });
    if (
      current?.status === BillingSubscriptionStatus.CANCELLED &&
      current.providerSubscriptionId === subscription.providerSubscriptionId
    ) {
      return "cancelled";
    }
    throw new BillingCheckoutConflictError();
  }
  if (immediate) {
    // Never claim an unpaid trial has been cancelled without confirmation.
    throw new BillingCheckoutConflictError();
  }

  // Keep pending, paused and grace states on their existing access rules.
  await prisma.$transaction(async (transaction) => {
    const active = await transaction.clinicSubscription.updateMany({
      where: {
        ...where,
        status: BillingSubscriptionStatus.ACTIVE,
      },
      data: {
        status: BillingSubscriptionStatus.CANCEL_AT_PERIOD_END,
        cancelAtPeriodEnd: true,
      },
    });
    if (active.count === 1) return;

    const otherCurrentState = await transaction.clinicSubscription.updateMany({
      where: {
        ...where,
        status: {
          in: CURRENT_STATUSES.filter(
            (status) => status !== BillingSubscriptionStatus.ACTIVE,
          ),
        },
      },
      data: { cancelAtPeriodEnd: true },
    });
    if (otherCurrentState.count !== 1) {
      throw new BillingCheckoutConflictError();
    }
  });
  return "scheduled";
}

export async function getClinicBillingUsage(clinicId: string) {
  const [patients, dentists, staff] = await Promise.all([
    prisma.patient.count({ where: { clinicId } }),
    prisma.clinicDentist.count({ where: { clinicId, active: true } }),
    prisma.clinicMembership.count({
      where: { clinicId, role: "STAFF", revokedAt: null },
    }),
  ]);

  return { patients, dentists, staff };
}
