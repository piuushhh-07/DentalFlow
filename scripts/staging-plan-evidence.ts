import assert from "node:assert/strict";
import { z } from "zod";

import type { DENTALFLOW_COMMERCIAL_PLANS } from "../src/features/billing/lib/billing-commercial-plans";

type CommercialPlan = (typeof DENTALFLOW_COMMERCIAL_PLANS)[number];

type StoredPlan = {
  code: string;
  currency: string;
  amountMinor: number;
  interval: string;
  intervalCount: number;
  totalBillingCycles: number;
  trialDays: number;
  graceDays: number;
  entitlements: unknown;
  providerPlanId: string | null;
};

export function verifyStoredCommercialPlan(
  plan: CommercialPlan,
  version: StoredPlan,
) {
  assert.equal(version.code, plan.code);
  assert.equal(version.currency, "INR");
  assert.equal(version.amountMinor, plan.amountMinor);
  assert.equal(version.interval, plan.interval);
  assert.equal(version.intervalCount, plan.intervalCount);
  assert.equal(version.totalBillingCycles, plan.totalBillingCycles);
  // New mandate-first trials use consented timing, not legacy trialDays.
  assert.equal(version.trialDays, 0);
  assert.equal(version.graceDays, 7);
  assert.deepEqual(version.entitlements, plan.entitlements);
  assert.ok(version.providerPlanId);
  assert.match(version.providerPlanId, /^plan_[a-zA-Z0-9]+$/);
  return version.providerPlanId;
}

const providerPlanSchema = z.object({
  id: z.string(),
  period: z.enum(["monthly", "yearly"]),
  interval: z.number().int(),
  item: z.object({ currency: z.string(), amount: z.number().int() }),
});

export function verifyProviderCommercialPlan(
  plan: CommercialPlan,
  providerPlanId: string,
  payload: unknown,
) {
  const parsed = providerPlanSchema.safeParse(payload);
  assert.ok(parsed.success, "Invalid Test Mode plan response");
  const remote = parsed.data;
  assert.equal(remote.id, providerPlanId);
  assert.equal(remote.item.currency, "INR");
  assert.equal(remote.item.amount, plan.amountMinor);
  assert.equal(remote.period, plan.interval === "MONTH" ? "monthly" : "yearly");
  assert.equal(remote.interval, plan.intervalCount);
}
