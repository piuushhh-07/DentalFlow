import assert from "node:assert/strict";
import test from "node:test";

import { DENTALFLOW_COMMERCIAL_PLANS } from "../src/features/billing/lib/billing-commercial-plans";
import {
  verifyProviderCommercialPlan,
  verifyStoredCommercialPlan,
} from "./staging-plan-evidence";

test("all six commercial plans require matching stored and provider terms", () => {
  for (const plan of DENTALFLOW_COMMERCIAL_PLANS) {
    const version = {
      ...plan,
      currency: "INR",
      trialDays: 0,
      graceDays: 7,
      providerPlanId: "plan_fixture",
    };
    const id = verifyStoredCommercialPlan(plan, version);
    const remote = {
      id,
      period: plan.interval === "MONTH" ? "monthly" : "yearly",
      interval: plan.intervalCount,
      item: { currency: "INR", amount: plan.amountMinor },
    };
    verifyProviderCommercialPlan(plan, id, remote);
    for (const change of [
      { code: "OTHER" },
      { currency: "USD" },
      { amountMinor: 1 },
      { interval: "DAY" },
      { intervalCount: 2 },
      { totalBillingCycles: 1 },
      { trialDays: 7 },
      { graceDays: 0 },
      { entitlements: {} },
      { providerPlanId: null },
      { providerPlanId: "../other" },
    ]) {
      assert.throws(() =>
        verifyStoredCommercialPlan(plan, { ...version, ...change }),
      );
    }
    for (const payload of [
      null,
      { ...remote, id: "plan_other" },
      { ...remote, period: "daily" },
      { ...remote, interval: 2 },
      { ...remote, item: { ...remote.item, currency: "USD" } },
      { ...remote, item: { ...remote.item, amount: 1 } },
    ]) {
      assert.throws(() => verifyProviderCommercialPlan(plan, id, payload));
    }
  }
});
