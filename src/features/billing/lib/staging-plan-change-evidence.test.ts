import assert from "node:assert/strict";
import test from "node:test";

import { verifyScheduledPlanChangeEvidence } from "./staging-plan-change-evidence";

test("scheduled change retains the current plan and matches the pending plan", () => {
  const now = Date.parse("2026-12-18T00:00:00Z");
  const periodEnd = new Date(now + 86_400_000);
  const expected = {
    providerId: "sub_fixture",
    clinicId: "clinic",
    subscriptionId: "subscription",
    currentPlanId: "plan_current",
    targetPlanId: "plan_target",
    periodEnd,
  };
  const current = {
    id: expected.providerId,
    entity: "subscription",
    status: "active",
    current_end: +periodEnd / 1_000,
    has_scheduled_changes: true,
    payment_method: "card",
    plan_id: expected.currentPlanId,
    notes: {
      clinic_id: expected.clinicId,
      local_subscription_id: expected.subscriptionId,
    },
  };
  const pending = {
    ...current,
    plan_id: expected.targetPlanId,
    change_scheduled_at: +periodEnd / 1_000,
  };
  verifyScheduledPlanChangeEvidence(expected, current, pending, now);

  for (const change of [
    { id: "sub_other" },
    { status: "halted" },
    { current_end: current.current_end + 1 },
    { has_scheduled_changes: false },
    { payment_method: "upi" },
    { plan_id: expected.targetPlanId },
    { notes: { ...current.notes, clinic_id: "other" } },
  ]) {
    assert.throws(() =>
      verifyScheduledPlanChangeEvidence(
        expected,
        { ...current, ...change },
        pending,
        now,
      ),
    );
  }
  for (const change of [
    { id: "sub_other" },
    { plan_id: expected.currentPlanId },
    { has_scheduled_changes: false },
    { change_scheduled_at: pending.change_scheduled_at + 1 },
    { change_scheduled_at: null },
    { notes: { ...current.notes, local_subscription_id: "other" } },
  ]) {
    assert.throws(() =>
      verifyScheduledPlanChangeEvidence(
        expected,
        current,
        { ...pending, ...change },
        now,
      ),
    );
  }
  assert.throws(() =>
    verifyScheduledPlanChangeEvidence(expected, current, pending, +periodEnd),
  );
});
