import assert from "node:assert/strict";
import test from "node:test";

import { DENTALFLOW_COMMERCIAL_PLANS } from "./billing-commercial-plans";
import { selectBillingInterval } from "./plan-selection";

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
