import assert from "node:assert/strict";
import test from "node:test";

import { DENTALFLOW_COMMERCIAL_PLANS } from "./billing-commercial-plans";
import {
  annualPlanSavings,
  planComparisonValue,
  selectBillingInterval,
} from "./plan-selection";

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

test("comparison reflects configured capacity and feature values only", () => {
  const monthly = DENTALFLOW_COMMERCIAL_PLANS.filter(
    (plan) => plan.interval === "MONTH",
  );
  assert.deepEqual(
    monthly.map((plan) =>
      planComparisonValue(plan.entitlements, "maxPatients", "limit"),
    ),
    ["300", "1,500", "5,000"],
  );
  assert.deepEqual(
    monthly.map((plan) =>
      planComparisonValue(plan.entitlements, "publicBooking", "feature"),
    ),
    ["Not included", "Included", "Included"],
  );
  assert.equal(
    planComparisonValue({}, "maxPatients", "limit"),
    "Not specified",
  );
  assert.equal(
    planComparisonValue({}, "publicBooking", "feature"),
    "Not specified",
  );
  assert.equal(
    planComparisonValue({ maxPatients: null }, "maxPatients", "limit"),
    "Not specified",
  );
});
