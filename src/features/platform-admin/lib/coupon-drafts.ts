import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { couponPolicySchema } from "../../billing/lib/coupon-policy";

type DraftTransaction = Pick<
  Prisma.TransactionClient,
  | "$queryRaw"
  | "platformCouponDraft"
  | "platformCoupon"
  | "platformCouponRedemption"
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
    where: { code: parsed.data.code, state: "DRAFT" },
    orderBy: { version: "desc" },
  });
  if (!latestDraft || latestDraft.endsAt <= now) return "not-found";

  const active = await tx.platformCoupon.findFirst({
    where: { code: parsed.data.code, state: "ACTIVE" },
    select: { id: true },
  });
  if (active) return "already-active";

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

export async function redeemPlatformCoupon(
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
  await tx.$queryRaw`
    SELECT pg_advisory_xact_lock(
      hashtextextended(${"coupon-redemption:" + code + ":" + input.clinicId}, 0)
    ) IS NULL
  `;

  const coupon = await tx.platformCoupon.findFirst({
    where: { code, state: "ACTIVE" },
    orderBy: { version: "desc" },
  });
  if (
    !coupon ||
    coupon.startsAt > now ||
    coupon.endsAt <= now ||
    !coupon.planCodes.includes(input.planCode)
  ) {
    return "ineligible";
  }

  const existing = await tx.platformCouponRedemption.findUnique({
    where: { redemptionKey: input.redemptionKey },
    select: { id: true },
  });
  if (existing) return "already-redeemed";

  const clinicRedemption = await tx.platformCouponRedemption.findUnique({
    where: {
      couponCode_clinicId: { couponCode: code, clinicId: input.clinicId },
    },
    select: { id: true },
  });
  if (clinicRedemption) return "already-used";

  const totalRedemptions = await tx.platformCouponRedemption.count({
    where: { couponCode: code, status: "REDEEMED" },
  });
  if (totalRedemptions >= coupon.maxRedemptions) return "limit-reached";

  if (coupon.firstSubscriptionOnly) {
    const subscriptionCount = await tx.clinicSubscription.count({
      where: { clinicId: input.clinicId },
    });
    if (subscriptionCount > 1) return "existing-clinic";
  }

  const discountMinor = Math.floor(
    (input.originalMinor * coupon.percent) / 100,
  );
  if (discountMinor < 1 || discountMinor >= input.originalMinor)
    return "ineligible";

  await tx.platformCouponRedemption.create({
    data: {
      couponCode: code,
      clinicId: input.clinicId,
      ownerUserId: input.ownerUserId,
      subscriptionId: input.subscriptionId,
      redemptionKey: input.redemptionKey,
      planCode: input.planCode,
      originalMinor: input.originalMinor,
      discountMinor,
      providerOfferId: coupon.providerOfferId,
      status: "REDEEMED",
      redeemedAt: now,
    },
  });
  return "redeemed";
}
