import type { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { z } from "zod";

import { couponPolicySchema } from "../../billing/lib/coupon-policy";

type DraftTransaction = Pick<
  Prisma.TransactionClient,
  | "$queryRaw"
  | "platformCouponDraft"
  | "platformCoupon"
  | "platformCouponRedemption"
  | "platformCouponRedemptionTransition"
  | "clinicSubscription"
>;

async function lockDraftOperator(tx: DraftTransaction, actorUserId: string) {
  const grants = await tx.$queryRaw<Array<{ userId: string }>>`
    SELECT "userId" FROM public.platform_operator_grants
    WHERE "userId" = ${actorUserId}::uuid
      AND role = 'VIEWER' AND "revokedAt" IS NULL
    FOR UPDATE
  `;
  return grants.length === 1;
}

async function lockCouponCode(tx: DraftTransaction, code: string) {
  await tx.$queryRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${"coupon-draft:" + code}, 0))
      IS NULL
  `;
}

const retireInput = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9][A-Z0-9-]{2,31}$/),
    expectedVersion: z.literal(1),
    confirmed: z.literal(true),
  })
  .strict();

// Internal persistence only. Future server actions must enforce their own
// MFA, dedicated allowlist and audited permission before calling these
// helpers within one transaction. No draft is redeemable.
export async function createCouponDraft(
  tx: DraftTransaction,
  actorUserId: string,
  input: unknown,
  now = new Date(),
) {
  const parsed = couponPolicySchema.safeParse(input);
  if (!parsed.success) return "invalid";
  const policy = parsed.data;
  const startsAt = new Date(policy.startsAt);
  const endsAt = new Date(policy.endsAt);
  if (
    !Number.isFinite(+now) ||
    !Number.isFinite(+startsAt) ||
    !Number.isFinite(+endsAt) ||
    endsAt <= now
  ) {
    return "invalid";
  }
  if (!(await lockDraftOperator(tx, actorUserId))) return "denied";
  await lockCouponCode(tx, policy.code);
  const latest = await tx.platformCouponDraft.findFirst({
    where: { code: policy.code },
    orderBy: { version: "desc" },
    select: { version: true },
  });
  if (latest) return "duplicate";
  await tx.platformCouponDraft.create({
    data: {
      ...policy,
      startsAt,
      endsAt,
      actorUserId,
      version: 1,
      state: "DRAFT",
    },
    select: { id: true },
  });
  return "created";
}

export async function retireCouponDraft(
  tx: DraftTransaction,
  actorUserId: string,
  input: unknown,
) {
  const parsed = retireInput.safeParse(input);
  if (!parsed.success) return "invalid";
  if (!(await lockDraftOperator(tx, actorUserId))) return "denied";
  const { code, expectedVersion } = parsed.data;
  await lockCouponCode(tx, code);
  const latest = await tx.platformCouponDraft.findFirst({
    where: { code },
    orderBy: { version: "desc" },
    select: {
      code: true,
      version: true,
      planCodes: true,
      percent: true,
      startsAt: true,
      endsAt: true,
      maxRedemptions: true,
      firstSubscriptionOnly: true,
      state: true,
    },
  });
  if (!latest) return "not-found";
  if (latest.version !== expectedVersion || latest.state !== "DRAFT")
    return "stale";
  const active = await tx.platformCoupon.findFirst({
    where: { code },
    orderBy: { version: "desc" },
  });
  if (active?.state === "ACTIVE") {
    // A reservation may already be creating a provider subscription. Do not
    // invalidate it mid-flight or silently change its accepted terms.
    const outstanding = await tx.platformCouponRedemption.count({
      where: { couponCode: code, status: "RESERVED" },
    });
    if (outstanding > 0) return "pending-redemptions";

    await tx.platformCoupon.create({
      data: {
        code,
        version: active.version + 1,
        actorUserId,
        planCodes: active.planCodes,
        percent: active.percent,
        startsAt: active.startsAt,
        endsAt: active.endsAt,
        maxRedemptions: active.maxRedemptions,
        firstSubscriptionOnly: active.firstSubscriptionOnly,
        providerOfferId: active.providerOfferId,
        discountDurationCycles: active.discountDurationCycles,
        state: "RETIRED",
      },
    });
  }
  await tx.platformCouponDraft.create({
    data: {
      ...latest,
      actorUserId,
      version: 2,
      state: "RETIRED",
    },
    select: { id: true },
  });
  return "retired";
}

const activationInput = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9][A-Z0-9-]{2,31}$/),
    providerOfferId: z
      .string()
      .trim()
      .regex(/^offer_[A-Za-z0-9]+$/),
    confirmed: z.literal(true),
  })
  .strict();

export async function activateCouponDraft(
  tx: DraftTransaction,
  actorUserId: string,
  input: unknown,
  now = new Date(),
) {
  const parsed = activationInput.safeParse(input);
  if (!parsed.success) return "invalid";
  if (!(await lockDraftOperator(tx, actorUserId))) return "denied";
  await lockCouponCode(tx, parsed.data.code);

  const latestDraft = await tx.platformCouponDraft.findFirst({
    where: { code: parsed.data.code },
    orderBy: { version: "desc" },
  });
  if (
    !latestDraft ||
    latestDraft.state !== "DRAFT" ||
    latestDraft.endsAt <= now
  )
    return "not-found";

  const active = await tx.platformCoupon.findFirst({
    where: { code: parsed.data.code },
    orderBy: { version: "desc" },
    select: { id: true, state: true },
  });
  if (active) {
    return active.state === "ACTIVE" ? "already-active" : "stale";
  }

  await tx.platformCoupon.create({
    data: {
      code: latestDraft.code,
      version: 1,
      actorUserId,
      planCodes: latestDraft.planCodes,
      percent: latestDraft.percent,
      startsAt: latestDraft.startsAt,
      endsAt: latestDraft.endsAt,
      maxRedemptions: latestDraft.maxRedemptions,
      firstSubscriptionOnly: latestDraft.firstSubscriptionOnly,
      providerOfferId: parsed.data.providerOfferId,
      state: "ACTIVE",
    },
  });
  return "activated";
}

export function couponRedemptionKey(
  clinicId: string,
  subscriptionId: string,
  code: string,
) {
  return createHash("sha256")
    .update(
      `coupon:${clinicId.trim()}:${subscriptionId.trim()}:${code.trim().toUpperCase()}`,
    )
    .digest("hex");
}

export async function reservePlatformCoupon(
  tx: DraftTransaction,
  input: {
    code: string;
    clinicId: string;
    ownerUserId: string;
    subscriptionId: string;
    redemptionKey: string;
    planCode: string;
    originalMinor: number;
  },
  now = new Date(),
) {
  const code = input.code.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{2,31}$/.test(code)) return "invalid";
  if (
    input.redemptionKey !==
      couponRedemptionKey(input.clinicId, input.subscriptionId, code) ||
    !Number.isSafeInteger(input.originalMinor) ||
    input.originalMinor < 1 ||
    input.originalMinor > 100_000_000 ||
    !Number.isFinite(+now)
  ) {
    return "invalid";
  }
  // Retirement, activation and new reservations serialize by coupon code.
  await lockCouponCode(tx, code);

  const coupon = await tx.platformCoupon.findFirst({
    where: { code },
    orderBy: { version: "desc" },
  });
  if (
    !coupon ||
    coupon.state !== "ACTIVE" ||
    coupon.startsAt > now ||
    coupon.endsAt <= now ||
    !coupon.planCodes.includes(input.planCode)
  ) {
    return "ineligible";
  }

  const discountMinor = Math.floor(
    (input.originalMinor * coupon.percent) / 100,
  );
  if (discountMinor < 1 || discountMinor >= input.originalMinor)
    return "ineligible";

  const termHash = createHash("sha256")
    .update(
      JSON.stringify({
        code,
        version: coupon.version,
        planCode: input.planCode,
        percent: coupon.percent,
        startsAt: coupon.startsAt.toISOString(),
        endsAt: coupon.endsAt.toISOString(),
        duration: 1,
        providerOfferId: coupon.providerOfferId,
        originalMinor: input.originalMinor,
        discountMinor,
        expectedMinor: input.originalMinor - discountMinor,
      }),
    )
    .digest("hex");

  const subscription = await tx.clinicSubscription.findFirst({
    where: {
      id: input.subscriptionId,
      clinicId: input.clinicId,
      status: "CHECKOUT_PENDING",
      planVersion: { code: input.planCode, amountMinor: input.originalMinor },
    },
    select: { id: true },
  });
  if (!subscription) return "invalid";

  const existing = await tx.platformCouponRedemption.findUnique({
    where: { redemptionKey: input.redemptionKey },
    select: {
      id: true,
      status: true,
      subscriptionId: true,
      couponCode: true,
      clinicId: true,
      ownerUserId: true,
      termHash: true,
    },
  });
  if (
    existing &&
    (existing.status === "RESERVED" || existing.status === "REDEEMED") &&
    existing.subscriptionId === input.subscriptionId &&
    existing.couponCode === code &&
    existing.clinicId === input.clinicId &&
    existing.ownerUserId === input.ownerUserId &&
    existing.termHash === termHash
  ) {
    return existing.status === "REDEEMED" ? "already-redeemed" : "reserved";
  }
  if (existing) return "invalid";

  const clinicRedemption = await tx.platformCouponRedemption.findUnique({
    where: {
      couponCode_clinicId: { couponCode: code, clinicId: input.clinicId },
    },
    select: { id: true },
  });
  if (clinicRedemption) return "already-used";

  const totalRedemptions = await tx.platformCouponRedemption.count({
    where: { couponCode: code, status: { in: ["RESERVED", "REDEEMED"] } },
  });
  if (totalRedemptions >= coupon.maxRedemptions) return "limit-reached";

  if (coupon.firstSubscriptionOnly) {
    const subscriptionCount = await tx.clinicSubscription.count({
      where: {
        clinicId: input.clinicId,
        id: { not: input.subscriptionId },
      },
    });
    if (subscriptionCount > 0) return "existing-clinic";
  }

  const redemption = await tx.platformCouponRedemption.create({
    data: {
      couponCode: code,
      clinicId: input.clinicId,
      ownerUserId: input.ownerUserId,
      subscriptionId: input.subscriptionId,
      redemptionKey: input.redemptionKey,
      planCode: input.planCode,
      couponVersion: coupon.version,
      percent: coupon.percent,
      discountDurationCycles: 1,
      startsAt: coupon.startsAt,
      endsAt: coupon.endsAt,
      originalMinor: input.originalMinor,
      discountMinor,
      expectedMinor: input.originalMinor - discountMinor,
      providerOfferId: coupon.providerOfferId,
      termHash,
      status: "RESERVED",
    },
    select: { id: true },
  });
  await tx.platformCouponRedemptionTransition.create({
    data: {
      redemptionId: redemption.id,
      status: "RESERVED",
      source: "CHECKOUT_RESERVED",
    },
  });
  return "reserved";
}

export async function finalizePlatformCoupon(
  tx: DraftTransaction,
  redemptionKey: string,
  subscriptionId: string,
  now = new Date(),
) {
  if (
    !/^[a-f0-9]{64}$/.test(redemptionKey) ||
    !/^[0-9a-f-]{36}$/i.test(subscriptionId)
  ) {
    return "invalid";
  }
  const updated = await tx.platformCouponRedemption.updateMany({
    where: { redemptionKey, subscriptionId, status: "RESERVED" },
    data: { status: "REDEEMED", redeemedAt: now },
  });
  if (updated.count === 1) {
    const redemption = await tx.platformCouponRedemption.findUnique({
      where: { redemptionKey },
      select: { id: true },
    });
    if (!redemption) throw new Error("Coupon reservation disappeared.");
    await tx.platformCouponRedemptionTransition.create({
      data: {
        redemptionId: redemption.id,
        status: "REDEEMED",
        source: "PROVIDER_CREATED",
      },
    });
  }
  if (updated.count === 1) return "redeemed";
  const existing = await tx.platformCouponRedemption.findUnique({
    where: { redemptionKey },
    select: { subscriptionId: true, status: true },
  });
  return existing?.subscriptionId === subscriptionId &&
    existing.status === "REDEEMED"
    ? "already-redeemed"
    : "invalid";
}

export async function releasePlatformCoupon(
  tx: DraftTransaction,
  redemptionKey: string,
) {
  const updated = await tx.platformCouponRedemption.updateMany({
    where: { redemptionKey, status: "RESERVED" },
    data: { status: "RELEASED" },
  });
  if (updated.count === 1) {
    const redemption = await tx.platformCouponRedemption.findUnique({
      where: { redemptionKey },
      select: { id: true },
    });
    if (!redemption) throw new Error("Coupon reservation disappeared.");
    await tx.platformCouponRedemptionTransition.create({
      data: {
        redemptionId: redemption.id,
        status: "RELEASED",
        source: "PROVIDER_REJECTED",
      },
    });
  }
}
