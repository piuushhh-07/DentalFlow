import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { couponPolicySchema } from "../../billing/lib/coupon-policy";

type DraftTransaction = Pick<
  Prisma.TransactionClient,
  "$queryRaw" | "platformCouponDraft"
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
