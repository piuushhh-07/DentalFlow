import assert from "node:assert/strict";
import test from "node:test";

import { DENTALFLOW_COMMERCIAL_PLANS } from "../../billing/lib/billing-commercial-plans";
import { commercialFeatureGroups } from "./product-features";

test("marketing feature labels follow commercial plan entitlements", () => {
  const groups = commercialFeatureGroups();
  assert.ok(groups.length > 0);
  for (const group of groups) {
    const expected = DENTALFLOW_COMMERCIAL_PLANS.filter(
      (plan) =>
        plan.interval === "MONTH" && plan.entitlements.features[group.key],
    ).map((plan) => plan.displayName);
    assert.deepEqual(group.plans, expected);
  }
  assert.ok(groups.every((group) => !group.plans.includes("Starter")));
  assert.ok(groups.every((group) => group.plans.length > 0));
});
