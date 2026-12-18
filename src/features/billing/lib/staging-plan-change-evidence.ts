import assert from "node:assert/strict";

type PlanChange = {
  providerId: string;
  clinicId: string;
  subscriptionId: string;
  currentPlanId: string;
  targetPlanId: string;
  periodEnd: Date;
};

function record(value: unknown): Record<string, unknown> {
  assert.ok(value && typeof value === "object" && !Array.isArray(value));
  return value as Record<string, unknown>;
}

export function verifyScheduledPlanChangeEvidence(
  expected: PlanChange,
  current: unknown,
  pending: unknown,
  now = Date.now(),
) {
  const boundary = +expected.periodEnd;
  assert.ok(Number.isFinite(now) && Number.isSafeInteger(boundary));
  assert.ok(boundary > now && boundary % 1_000 === 0);
  assert.notEqual(expected.currentPlanId, expected.targetPlanId);

  const subscription = record(current);
  const change = record(pending);
  for (const item of [subscription, change]) {
    assert.equal(item.id, expected.providerId);
    assert.equal(item.entity, "subscription");
    assert.equal(item.status, "active");
    assert.equal(item.current_end, boundary / 1_000);
    assert.equal(item.has_scheduled_changes, true);
    const notes = record(item.notes);
    assert.equal(notes.clinic_id, expected.clinicId);
    assert.equal(notes.local_subscription_id, expected.subscriptionId);
  }
  assert.equal(subscription.payment_method, "card");
  assert.equal(subscription.plan_id, expected.currentPlanId);
  assert.equal(change.plan_id, expected.targetPlanId);
  assert.equal(change.change_scheduled_at, boundary / 1_000);
}
