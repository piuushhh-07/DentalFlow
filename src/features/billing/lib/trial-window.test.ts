import assert from "node:assert/strict";
import test from "node:test";
import { canUsePaidEntitlements } from "./billing-validation";
import {
  TRIAL_DURATION,
  TRIAL_AUTHORIZATION_WINDOW,
  canConfirmTrialAuthorization,
  remainingTrialDays,
  trialDashboardNotice,
  formatTrialDeadline,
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

test("only timely authenticated mandates can activate a reserved provider trial", () => {
  const deadline = new Date(+start + TRIAL_AUTHORIZATION_WINDOW);
  const reserved = {
    ...trial,
    status: "CHECKOUT_PENDING" as const,
    providerSubscriptionId: "sub_test",
    trialStartedAt: null,
    providerCheckoutAttemptedAt: start,
    checkoutExpiresAt: deadline,
    trialEndsAt: new Date(+deadline + TRIAL_DURATION),
  };
  const event = {
    eventType: "subscription.authenticated",
    providerStatus: "authenticated",
    eventCreatedAt: start,
  };
  assert.equal(
    canConfirmTrialAuthorization(reserved, event, "plan_test", "plan_test"),
    true,
  );
  assert.equal(canUsePaidEntitlements(reserved, start), false);
  assert.equal(
    canConfirmTrialAuthorization(reserved, event, "other", "plan_test"),
    false,
  );
  for (const invalid of [
    { ...event, eventType: "subscription.updated" },
    { ...event, providerStatus: "created" },
    { ...event, eventCreatedAt: new Date(+deadline + 1000) },
    { ...event, eventCreatedAt: new Date(+start - 1000) },
  ]) {
    assert.equal(
      canConfirmTrialAuthorization(reserved, invalid, "plan_test", "plan_test"),
      false,
    );
  }
  const authorized = {
    ...reserved,
    status: "TRIALING" as const,
    trialStartedAt: start,
  };
  assert.equal(remainingTrialDays(authorized, start), 7);
  assert.equal(canUsePaidEntitlements(authorized, start), true);
  assert.equal(
    canUsePaidEntitlements(authorized, authorized.trialEndsAt),
    false,
  );
  assert.equal(
    canUsePaidEntitlements(
      { ...authorized, providerCheckoutAttemptedAt: null },
      start,
    ),
    false,
  );
  assert.equal(
    canUsePaidEntitlements(
      { ...authorized, checkoutExpiresAt: new Date(+deadline - 1000) },
      start,
    ),
    false,
  );
});

test("dashboard distinguishes legacy trials from authorized AutoPay trials", () => {
  const deadline = new Date(+start + TRIAL_AUTHORIZATION_WINDOW);
  const authorized = {
    ...trial,
    providerSubscriptionId: "sub_test",
    providerCheckoutAttemptedAt: start,
    checkoutExpiresAt: deadline,
    trialEndsAt: new Date(+deadline + TRIAL_DURATION),
  };
  assert.match(trialDashboardNotice(trial, start)!.detail, /No automatic/);
  assert.match(
    trialDashboardNotice(authorized, start)!.detail,
    /charge is scheduled/,
  );
  assert.equal(trialDashboardNotice(authorized, authorized.trialEndsAt), null);
  assert.equal(
    trialDashboardNotice({ ...authorized, status: "CHECKOUT_PENDING" }, start),
    null,
  );
});

test("expiry does not restore access until a verified provider payment covers the new period", () => {
  assert.equal(TRIAL_DURATION, 168 * 3600000);
  assert.equal(
    trialDashboardNotice(trial, start)?.endsAt,
    trial.trialEndsAt.toISOString(),
  );
  assert.equal(trialDashboardNotice(trial, start)?.scheduled, false);
  const now = trial.trialEndsAt;
  const pending = {
    ...trial,
    status: "CHECKOUT_PENDING" as const,
    providerSubscriptionId: "subscription",
    currentPeriodEnd: new Date(+now + 86400000),
  };
  const active = { ...pending, status: "ACTIVE" as const };
  assert.equal(canUsePaidEntitlements(pending, now), false);
  assert.equal(canUsePaidEntitlements(active, now), false);
  const verified = { ...active, payments: [{ id: "verified" }] };
  assert.equal(canUsePaidEntitlements(verified, now), true);
  assert.equal(
    canUsePaidEntitlements(verified, verified.currentPeriodEnd),
    false,
  );
  assert.equal(
    canUsePaidEntitlements({ ...trial, status: "EXPIRED" }, start),
    false,
  );
});

test("dashboard reports the actual remaining time without rounding the final minute to a day", () => {
  const deadline = +trial.trialEndsAt;
  assert.equal(trialDashboardNotice(trial, start)?.remaining, "168h 0m");
  assert.equal(
    trialDashboardNotice(trial, new Date(deadline - 3599999))?.remaining,
    "0h 59m",
  );
  assert.equal(
    trialDashboardNotice(trial, new Date(deadline - 1))?.remaining,
    "Less than one minute",
  );
  assert.equal(trialDashboardNotice(trial, new Date(deadline)), null);
});

test("clinic time zone affects only presentation of a UTC deadline", () => {
  const iso = "2026-12-28T00:00:00.000Z";
  assert.match(formatTrialDeadline(iso, "Asia/Kolkata"), /05:30:00/);
  assert.equal(formatTrialDeadline(iso, "Invalid/Zone"), iso);
});
