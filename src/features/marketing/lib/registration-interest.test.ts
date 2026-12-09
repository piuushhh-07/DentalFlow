import assert from "node:assert/strict";
import test from "node:test";

import { DENTALFLOW_COMMERCIAL_PLANS } from "../../billing/lib/billing-commercial-plans";
import {
  registrationInterest,
  registrationInterestHref,
} from "./registration-interest";

test("registration interest accepts only the six commercial plan codes", () => {
  assert.equal(DENTALFLOW_COMMERCIAL_PLANS.length, 6);
  for (const plan of DENTALFLOW_COMMERCIAL_PLANS) {
    assert.equal(registrationInterest(plan.code), plan);
    assert.equal(
      registrationInterestHref(plan.code),
      "/register?plan=" + plan.code,
    );
  }
});

test("invalid and repeated plan hints cannot select a subscription", () => {
  for (const value of [
    undefined,
    null,
    ["STARTER_MONTHLY", "CLINIC_PLUS_ANNUAL"],
    "STARTER_MONTHLY&price=0",
    "https://example.com",
    "starter_monthly",
  ]) {
    assert.equal(registrationInterest(value), null);
  }
  assert.equal(registrationInterestHref("https://example.com"), "/register");
});
