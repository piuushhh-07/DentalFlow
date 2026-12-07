import assert from "node:assert/strict";
import test from "node:test";

import {
  buildTrialConsent,
  matchesTrialConsent,
  trialAuthorizationDeadline,
  trialConsentSchema,
} from "./trial-consent";
import { DENTALFLOW_COMMERCIAL_PLANS } from "./billing-commercial-plans";
import { TRIAL_DURATION } from "./trial-window";

const now = new Date("2026-12-07T06:00:00Z");
const deadline = trialAuthorizationDeadline(now);

test("all six commercial plans bind exact recurring prices and schedule", () => {
  for (const entry of DENTALFLOW_COMMERCIAL_PLANS) {
    const plan = {
      ...entry,
      id: "20000000-0000-4000-8000-000000000001",
      currency: "INR",
    };
    const consent = buildTrialConsent(plan, deadline);
    assert.equal(matchesTrialConsent(consent, plan, now), true);
    assert.equal(consent.firstChargeAt - deadline, TRIAL_DURATION);
    assert.equal(matchesTrialConsent(consent, plan, new Date(deadline)), false);
    const tampered = [
      { ...consent, amountMinor: 1 },
      { ...consent, firstChargeAt: consent.firstChargeAt - 1000 },
      { ...consent, checkoutExpiresAt: deadline + 1000 },
      { ...consent, planVersionId: "30000000-0000-4000-8000-000000000001" },
    ];
    for (const value of tampered) {
      assert.equal(matchesTrialConsent(value, plan, now), false);
    }
    assert.equal(
      trialConsentSchema.safeParse({ ...consent, accepted: false }).success,
      false,
    );
  }
});
