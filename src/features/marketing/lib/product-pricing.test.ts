import assert from "node:assert/strict";
import test from "node:test";

import { DENTALFLOW_COMMERCIAL_PLANS } from "../../billing/lib/billing-commercial-plans";
import { publicPricingPlans } from "./product-pricing";

test("public pricing uses all six catalogue prices and exact annual savings", () => {
  const plans = publicPricingPlans();
  assert.equal(plans.length, 3);
  for (const plan of plans) {
    const monthly = DENTALFLOW_COMMERCIAL_PLANS.find(
      (entry) => entry.code === plan.code,
    );
    const annual = DENTALFLOW_COMMERCIAL_PLANS.find(
      (entry) => entry.code === plan.code.replace(/_MONTHLY$/, "_ANNUAL"),
    );
    assert.ok(monthly && annual);
    assert.equal(plan.monthlyAmount, monthly.amountMinor);
    assert.equal(plan.annualAmount, annual.amountMinor);
    assert.equal(
      plan.annualSavings,
      monthly.amountMinor * 12 - annual.amountMinor,
    );
    assert.deepEqual(plan.entitlements, monthly.entitlements);
    assert.deepEqual(monthly.entitlements, annual.entitlements);
  }
});
