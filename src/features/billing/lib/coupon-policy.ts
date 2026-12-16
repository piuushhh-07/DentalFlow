import { z } from "zod";

import { DENTALFLOW_COMMERCIAL_PLANS } from "./billing-commercial-plans";

const planCodes = DENTALFLOW_COMMERCIAL_PLANS.map((plan) => plan.code);

export const couponPolicySchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9][A-Z0-9-]{2,31}$/),
    planCodes: z.array(z.enum(planCodes)).min(1).max(6),
    percent: z.number().int().min(1).max(50),
    startsAt: z.number().int().nonnegative().safe(),
    endsAt: z.number().int().nonnegative().safe(),
    maxRedemptions: z.number().int().min(1).max(10000),
    firstSubscriptionOnly: z.boolean(),
  })
  .strict()
  .refine(
    (policy) =>
      policy.endsAt > policy.startsAt &&
      policy.endsAt - policy.startsAt <= 90 * 86400000 &&
      new Set(policy.planCodes).size === policy.planCodes.length,
  );

const contextSchema = z
  .object({
    planCode: z.enum(planCodes),
    now: z.number().int().nonnegative().safe(),
    totalRedemptions: z.number().int().nonnegative().safe(),
    clinicRedemptions: z.number().int().nonnegative().safe(),
    hasSubscriptionHistory: z.boolean(),
  })
  .strict();

// Preview only. These values must never authorize checkout or entitlements.
// A future redemption service must derive counts and history transactionally,
// bind a provider-confirmed price, and preserve existing mandate terms.
export function previewCoupon(policyInput: unknown, contextInput: unknown) {
  const policy = couponPolicySchema.safeParse(policyInput);
  const context = contextSchema.safeParse(contextInput);
  if (!policy.success || !context.success)
    return { status: "invalid" } as const;
  const rule = policy.data;
  const current = context.data;
  if (current.clinicRedemptions > current.totalRedemptions)
    return { status: "invalid" } as const;
  if (current.now < rule.startsAt) return { status: "scheduled" } as const;
  if (current.now >= rule.endsAt) return { status: "expired" } as const;
  if (!rule.planCodes.includes(current.planCode))
    return { status: "wrong-plan" } as const;
  if (current.clinicRedemptions > 0) return { status: "already-used" } as const;
  if (current.totalRedemptions >= rule.maxRedemptions)
    return { status: "limit-reached" } as const;
  if (rule.firstSubscriptionOnly && current.hasSubscriptionHistory)
    return { status: "existing-clinic" } as const;

  const plan = DENTALFLOW_COMMERCIAL_PLANS.find(
    (entry) => entry.code === current.planCode,
  );
  if (!plan) return { status: "invalid" } as const;
  const discountMinor = Math.floor((plan.amountMinor * rule.percent) / 100);
  return {
    status: "eligible",
    code: rule.code,
    originalMinor: plan.amountMinor,
    discountMinor,
    exampleMinor: plan.amountMinor - discountMinor,
  } as const;
}
