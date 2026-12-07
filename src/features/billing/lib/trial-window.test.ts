import assert from "node:assert/strict";
import test from "node:test";
import { canUsePaidEntitlements } from "./billing-validation";
import {
  TRIAL_DURATION,
  remainingTrialDays,
  shouldCancelTrialImmediately,
} from "./trial-window";

const start = new Date("2026-12-01T20:00:00Z");
const trial = {
  status: "TRIALING" as const,
  providerSubscriptionId: null,
  currentPeriodEnd: null,
  graceUntil: null,
  trialStartedAt: start,
  trialEndsAt: new Date(+start + TRIAL_DURATION),
};

test("the local trial grants exactly seven days starting at enrollment", () => {
  for (const [offset, days] of [
    [-1, 0],
    [0, 7],
    [86400000, 6],
    [TRIAL_DURATION - 1, 1],
    [TRIAL_DURATION, 0],
    [TRIAL_DURATION + 1, 0],
  ]) {
    const now = new Date(+start + offset);
    assert.equal(remainingTrialDays(trial, now), days);
    assert.equal(canUsePaidEntitlements(trial, now), days > 0);
  }
});
test("provider trials, damaged windows and pending checkouts cannot unlock access", () => {
  for (const override of [
    { providerSubscriptionId: "sub_test" },
    { trialStartedAt: null },
    { trialEndsAt: null },
    { trialEndsAt: new Date(+trial.trialEndsAt + 1) },
    { status: "CHECKOUT_PENDING" as const },
  ]) {
    assert.equal(
      canUsePaidEntitlements({ ...trial, ...override }, start),
      false,
    );
  }
});

test("only unpaid provider trial subscriptions require immediate cancellation", () => {
  assert.equal(
    shouldCancelTrialImmediately({
      trialEndsAt: trial.trialEndsAt,
      payments: [],
    }),
    true,
  );
  assert.equal(
    shouldCancelTrialImmediately({
      trialEndsAt: trial.trialEndsAt,
      payments: [{ id: "payment" }],
    }),
    false,
  );
  assert.equal(
    shouldCancelTrialImmediately({ trialEndsAt: null, payments: [] }),
    false,
  );
});
