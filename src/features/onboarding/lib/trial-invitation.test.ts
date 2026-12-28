import assert from "node:assert/strict";
import test from "node:test";
import { invitedTrialPlan } from "./trial-invitation";
import { DENTALFLOW_COMMERCIAL_PLANS } from "@/features/billing/lib/billing-commercial-plans";

const ownerId = "10000000-0000-4000-8000-000000000001";
const invitation = { ownerId, planCode: "PROFESSIONAL_MONTHLY" };

test("trial invitations require a single exact owner and an existing commercial plan", () => {
  for (const plan of DENTALFLOW_COMMERCIAL_PLANS) {
    assert.equal(
      invitedTrialPlan(
        ownerId,
        JSON.stringify([{ ownerId, planCode: plan.code }]),
      ),
      plan,
    );
  }
  for (const configuration of [
    undefined,
    "",
    "{",
    "[]",
    JSON.stringify(invitation),
    JSON.stringify([invitation, invitation]),
    JSON.stringify([{ ...invitation, planCode: "OTHER" }]),
    JSON.stringify([{ ...invitation, duration: 999 }]),
  ]) {
    assert.equal(invitedTrialPlan(ownerId, configuration), null);
  }
});

test("a different or recreated identity cannot reuse another owner's invitation", () => {
  assert.equal(
    invitedTrialPlan(
      "10000000-0000-4000-8000-000000000002",
      JSON.stringify([invitation]),
    ),
    null,
  );
});
