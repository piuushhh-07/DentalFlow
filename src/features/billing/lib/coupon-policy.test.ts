import assert from "node:assert/strict";
import test from "node:test";

import { DENTALFLOW_COMMERCIAL_PLANS } from "./billing-commercial-plans";
import { previewCoupon } from "./coupon-policy";

const now = Date.parse("2026-12-16T00:00:00Z");
const rule = {
  code: " launch-10 ",
  planCodes: DENTALFLOW_COMMERCIAL_PLANS.map((plan) => plan.code),
  percent: 10,
  startsAt: now,
  endsAt: now + 86400000,
  maxRedemptions: 100,
  firstSubscriptionOnly: true,
};
const context = {
  planCode: "STARTER_MONTHLY",
  now,
  totalRedemptions: 0,
  clinicRedemptions: 0,
  hasSubscriptionHistory: false,
};

test("coupon preview uses canonical prices for all six plan intervals", () => {
  for (const plan of DENTALFLOW_COMMERCIAL_PLANS) {
    const result = previewCoupon(rule, { ...context, planCode: plan.code });
    assert.deepEqual(result, {
      status: "eligible",
      code: "LAUNCH-10",
      originalMinor: plan.amountMinor,
      discountMinor: Math.floor(plan.amountMinor / 10),
      exampleMinor: plan.amountMinor - Math.floor(plan.amountMinor / 10),
    });
  }
});

test("coupon preview enforces exclusive expiry and scope", () => {
  assert.equal(
    previewCoupon(rule, { ...context, now: now - 1 }).status,
    "scheduled",
  );
  assert.equal(
    previewCoupon(rule, { ...context, now: rule.endsAt }).status,
    "expired",
  );
  assert.equal(
    previewCoupon({ ...rule, planCodes: ["CLINIC_PLUS_ANNUAL"] }, context)
      .status,
    "wrong-plan",
  );
  assert.equal(
    previewCoupon(rule, { ...context, hasSubscriptionHistory: true }).status,
    "existing-clinic",
  );
  assert.equal(
    previewCoupon(rule, { ...context, totalRedemptions: 100 }).status,
    "limit-reached",
  );
  assert.equal(
    previewCoupon(rule, {
      ...context,
      totalRedemptions: 1,
      clinicRedemptions: 1,
    }).status,
    "already-used",
  );
});

test("coupon preview rejects invalid discounts, dates and usage counters", () => {
  for (const input of [
    { ...rule, code: "bad code" },
    { ...rule, percent: 0 },
    { ...rule, percent: 51 },
    { ...rule, percent: 1.5 },
    { ...rule, endsAt: rule.startsAt },
    { ...rule, endsAt: now + 91 * 86400000 },
    { ...rule, planCodes: ["UNKNOWN"] },
    { ...rule, planCodes: ["STARTER_MONTHLY", "STARTER_MONTHLY"] },
    { ...rule, maxRedemptions: 0 },
  ]) {
    assert.equal(previewCoupon(input, context).status, "invalid");
  }
  assert.equal(
    previewCoupon(rule, { ...context, clinicRedemptions: 1 }).status,
    "invalid",
  );
  assert.equal(
    previewCoupon(rule, { ...context, totalRedemptions: -1 }).status,
    "invalid",
  );
});
