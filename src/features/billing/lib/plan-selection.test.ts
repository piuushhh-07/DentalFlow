import assert from "node:assert/strict";
import test from "node:test";

import { DENTALFLOW_COMMERCIAL_PLANS } from "./billing-commercial-plans";
import { annualPlanSavings, selectBillingInterval } from "./plan-selection";

test("both billing intervals show the three corresponding checkout variants in price order", () => {
  const catalogue = [...DENTALFLOW_COMMERCIAL_PLANS].reverse();
  for (const interval of ["MONTH", "YEAR"] as const) {
    const result = selectBillingInterval(catalogue, interval);
    assert.deepEqual(result.intervals, ["MONTH", "YEAR"]);
    assert.equal(result.selected, interval);
    const suffix = interval === "MONTH" ? "MONTHLY" : "ANNUAL";
    assert.deepEqual(
      result.plans.map((plan) => plan.code),
      ["STARTER", "PROFESSIONAL", "CLINIC_PLUS"].map(
        (tier) => tier + "_" + suffix,
      ),
    );
  }
});

test("partial and empty catalogues only offer configured variants", () => {
  const annual = DENTALFLOW_COMMERCIAL_PLANS[1];
  assert.deepEqual(selectBillingInterval([annual], "MONTH"), {
    intervals: ["YEAR"],
    selected: "YEAR",
    plans: [annual],
  });
  assert.deepEqual(selectBillingInterval([], "YEAR"), {
    intervals: [],
    selected: undefined,
    plans: [],
  });
});

test("annual savings use comparable configured prices rather than marketing claims", () => {
  const plans = DENTALFLOW_COMMERCIAL_PLANS.map((plan) => ({
    ...plan,
    currency: "INR",
  }));
  const annuals = plans.filter((plan) => plan.interval === "YEAR");
  assert.deepEqual(
    annuals.map((plan) => annualPlanSavings(plan, plans)),
    [98900, 198900, 298900],
  );
  const annual = annuals[0];
  assert.equal(annualPlanSavings(annual, [annual]), null);
  assert.equal(annualPlanSavings({ ...annual, currency: "USD" }, plans), null);
  assert.equal(
    annualPlanSavings({ ...annual, amountMinor: 999900 }, plans),
    null,
  );
  assert.equal(annualPlanSavings({ ...annual, intervalCount: 2 }, plans), null);
});
