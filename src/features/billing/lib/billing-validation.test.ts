import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import {
  BillingSubscriptionStatus,
  BillingWebhookStatus,
  ClinicRole,
} from "@prisma/client";

import {
  authorizeClinicMembership,
  authorizeClinicRole,
  ClinicAccessDeniedError,
  ClinicRoleDeniedError,
} from "@/features/auth/lib/authorization";
import { DENTALFLOW_PLAN_ENTITLEMENTS } from "@/features/billing/lib/billing-plan-catalog";
import {
  billingEntitlementsSchema,
  canApplyRazorpayEvent,
  canReplaceExpiredBillingGrace,
  canUsePaidEntitlements,
  effectiveRenewalPlan,
  hasBillingGracePeriodExpired,
  isWebhookClaimAvailable,
  nextBillingSubscriptionState,
} from "@/features/billing/lib/billing-validation";
import {
  isRazorpayCheckoutUrl,
  verifyRazorpayWebhookSignature,
} from "@/features/billing/lib/razorpay-signature";

const baseTime = new Date("2026-10-24T12:00:00.000Z");

function snapshot(
  overrides: Partial<{
    status: BillingSubscriptionStatus;
    lastProviderEventCreatedAt: Date | null;
    currentPeriodStart: Date | null;
    currentPeriodEnd: Date | null;
    trialEndsAt: Date | null;
    graceUntil: Date | null;
    cancelAtPeriodEnd: boolean;
  }> = {},
) {
  return {
    status: BillingSubscriptionStatus.CHECKOUT_PENDING,
    lastProviderEventCreatedAt: null,
    currentPeriodStart: null,
    currentPeriodEnd: null,
    trialEndsAt: null,
    graceUntil: null,
    cancelAtPeriodEnd: false,
    ...overrides,
  };
}

test("verifies Razorpay HMAC-SHA256 against the exact raw request body", () => {
  const secret = "synthetic-webhook-secret";
  const body = '{"event":"subscription.activated","created_at":1}';
  const signature = createHmac("sha256", secret).update(body).digest("hex");

  assert.equal(verifyRazorpayWebhookSignature(body, signature, secret), true);
  assert.equal(
    verifyRazorpayWebhookSignature(`${body} `, signature, secret),
    false,
  );
  assert.equal(
    verifyRazorpayWebhookSignature(body, "not-a-signature", secret),
    false,
  );
});

test("accepts only HTTPS Razorpay-hosted checkout links", () => {
  assert.equal(isRazorpayCheckoutUrl("https://rzp.io/i/test-checkout"), true);
  assert.equal(isRazorpayCheckoutUrl("http://rzp.io/i/test-checkout"), false);
  assert.equal(isRazorpayCheckoutUrl("https://example.com/checkout"), false);
});

test("a processing webhook missing its lease can be reclaimed", () => {
  assert.equal(
    isWebhookClaimAvailable(
      BillingWebhookStatus.PROCESSING,
      null,
      baseTime,
      60_000,
    ),
    true,
  );
  assert.equal(
    isWebhookClaimAvailable(
      BillingWebhookStatus.PROCESSED,
      null,
      baseTime,
      60_000,
    ),
    false,
  );
});

test("rejects duplicate processed webhook claims and reclaims stale failures", () => {
  assert.equal(
    isWebhookClaimAvailable(
      BillingWebhookStatus.PROCESSED,
      baseTime,
      baseTime,
      60_000,
    ),
    false,
  );
  assert.equal(
    isWebhookClaimAvailable(
      BillingWebhookStatus.PROCESSING,
      baseTime,
      new Date(baseTime.getTime() + 59_999),
      60_000,
    ),
    false,
  );
  assert.equal(
    isWebhookClaimAvailable(
      BillingWebhookStatus.PROCESSING,
      baseTime,
      new Date(baseTime.getTime() + 60_000),
      60_000,
    ),
    true,
  );
  assert.equal(
    isWebhookClaimAvailable(
      BillingWebhookStatus.FAILED,
      null,
      baseTime,
      60_000,
    ),
    true,
  );
});

test("ignores out-of-order subscription notifications without regressing status", () => {
  const lastEvent = new Date(baseTime.getTime() + 20_000);
  const current = snapshot({
    status: BillingSubscriptionStatus.CANCELLED,
    lastProviderEventCreatedAt: lastEvent,
  });
  const next = nextBillingSubscriptionState(
    current,
    {
      eventType: "subscription.activated",
      eventCreatedAt: new Date(baseTime.getTime() + 10_000),
      providerStatus: "active",
    },
    7,
    true,
  );

  assert.deepEqual(next, current);
  assert.equal(canApplyRazorpayEvent(lastEvent, baseTime), false);
  assert.equal(canApplyRazorpayEvent(lastEvent, lastEvent), false);
});

test("requires a verified subscription before granting paid access", () => {
  assert.equal(canUsePaidEntitlements(null, baseTime), false);
  assert.equal(
    canUsePaidEntitlements(
      snapshot({ status: BillingSubscriptionStatus.CHECKOUT_PENDING }),
      baseTime,
    ),
    false,
  );
});

test("does not grant trial access and restores access only after activation", () => {
  const trialEndsAt = new Date(baseTime.getTime() + 14 * 24 * 60 * 60 * 1000);
  const trialing = snapshot({
    status: BillingSubscriptionStatus.TRIALING,
    trialEndsAt,
  });
  assert.equal(canUsePaidEntitlements(trialing, baseTime), false);

  const active = nextBillingSubscriptionState(
    {
      ...trialing,
      status: BillingSubscriptionStatus.CHECKOUT_PENDING,
      trialEndsAt: null,
      graceUntil: new Date(baseTime.getTime() + 7 * 24 * 60 * 60 * 1000),
    },
    {
      eventType: "subscription.activated",
      eventCreatedAt: new Date(baseTime.getTime() + 60_000),
      providerStatus: "active",
    },
    7,
    true,
  );
  assert.equal(active.status, BillingSubscriptionStatus.ACTIVE);
  assert.equal(canUsePaidEntitlements(active, baseTime), true);
});

test("payment failures begin a fixed grace window that is not extended by retries", () => {
  const firstFailureAt = new Date(baseTime.getTime() + 10_000);
  const firstFailure = nextBillingSubscriptionState(
    snapshot(),
    {
      eventType: "subscription.pending",
      eventCreatedAt: firstFailureAt,
      providerStatus: "pending",
    },
    7,
    true,
  );
  assert.equal(firstFailure.status, BillingSubscriptionStatus.PAST_DUE);
  assert.equal(
    firstFailure.graceUntil?.getTime(),
    firstFailureAt.getTime() + 7 * 24 * 60 * 60 * 1000,
  );

  const retry = nextBillingSubscriptionState(
    firstFailure,
    {
      eventType: "subscription.halted",
      eventCreatedAt: new Date(firstFailureAt.getTime() + 24 * 60 * 60 * 1000),
      providerStatus: "halted",
    },
    7,
    true,
  );
  assert.equal(retry.status, BillingSubscriptionStatus.GRACE_PERIOD);
  assert.equal(retry.graceUntil, firstFailure.graceUntil);
  assert.equal(
    canUsePaidEntitlements(
      {
        status: retry.status,
        currentPeriodEnd: null,
        trialEndsAt: null,
        graceUntil: retry.graceUntil,
      },
      retry.graceUntil!,
    ),
    false,
  );
});

test("grace expiry is detected only after the configured deadline", () => {
  const graceUntil = new Date(baseTime.getTime() + 7 * 24 * 60 * 60 * 1000);
  const pastDue = {
    status: BillingSubscriptionStatus.PAST_DUE,
    graceUntil,
  };
  const gracePeriod = {
    status: BillingSubscriptionStatus.GRACE_PERIOD,
    graceUntil,
  };

  assert.equal(hasBillingGracePeriodExpired(pastDue, baseTime), false);
  assert.equal(hasBillingGracePeriodExpired(gracePeriod, graceUntil), true);
  assert.equal(
    hasBillingGracePeriodExpired(
      { status: BillingSubscriptionStatus.ACTIVE, graceUntil },
      new Date(graceUntil.getTime() + 1),
    ),
    false,
  );
  assert.equal(
    hasBillingGracePeriodExpired(
      { status: BillingSubscriptionStatus.GRACE_PERIOD, graceUntil: null },
      new Date(graceUntil.getTime() + 1),
    ),
    false,
  );
});

test("expired grace permits replacement only when no provider attempt exists", () => {
  const graceUntil = new Date(baseTime.getTime() + 60_000);
  for (const status of ["PAST_DUE", "GRACE_PERIOD"]) {
    const subscription = { status, graceUntil, checkoutUnsent: true };
    assert.equal(canReplaceExpiredBillingGrace(subscription, baseTime), false);
    assert.equal(canReplaceExpiredBillingGrace(subscription, graceUntil), true);
    assert.equal(
      canReplaceExpiredBillingGrace(
        { ...subscription, checkoutUnsent: false },
        graceUntil,
      ),
      false,
    );
  }
  assert.equal(
    canReplaceExpiredBillingGrace(
      { status: "ACTIVE", graceUntil, checkoutUnsent: true },
      graceUntil,
    ),
    false,
  );
});

test("cancellation preserves scheduled-period access but ends access when final", () => {
  const periodEnd = new Date(baseTime.getTime() + 3 * 24 * 60 * 60 * 1000);
  const scheduled = {
    ...snapshot({
      status: BillingSubscriptionStatus.CANCEL_AT_PERIOD_END,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: true,
    }),
    payments: [{ id: "fixture" }],
  };
  assert.equal(
    canUsePaidEntitlements({ ...scheduled, payments: [] }, baseTime),
    false,
  );
  assert.equal(
    canUsePaidEntitlements({ ...scheduled, currentPeriodEnd: null }, baseTime),
    false,
  );
  assert.equal(canUsePaidEntitlements(scheduled, baseTime), true);
  assert.equal(canUsePaidEntitlements(scheduled, periodEnd), false);

  const renewedButScheduled = nextBillingSubscriptionState(
    {
      ...scheduled,
      lastProviderEventCreatedAt: baseTime,
    },
    {
      eventType: "subscription.charged",
      eventCreatedAt: new Date(baseTime.getTime() + 1_000),
      providerStatus: "active",
    },
    7,
    true,
  );
  assert.equal(
    renewedButScheduled.status,
    BillingSubscriptionStatus.CANCEL_AT_PERIOD_END,
  );
  assert.equal(renewedButScheduled.cancelAtPeriodEnd, true);

  const cancelled = nextBillingSubscriptionState(
    renewedButScheduled,
    {
      eventType: "subscription.cancelled",
      eventCreatedAt: periodEnd,
      providerStatus: "cancelled",
    },
    7,
    true,
  );
  assert.equal(cancelled.status, BillingSubscriptionStatus.CANCELLED);
  assert.equal(canUsePaidEntitlements(cancelled, baseTime), false);
});

test("validates only known server-side plan limits", () => {
  assert.deepEqual(
    billingEntitlementsSchema.parse({
      maxPatients: 500,
      maxMonthlyAppointments: 1000,
    }),
    {
      maxPatients: 500,
      maxMonthlyAppointments: 1000,
      features: {
        fullInsuranceClaims: false,
        inventoryManagement: false,
        dentalLabManagement: false,
        expenseManagement: false,
        advancedPermissions: false,
        publicBooking: false,
        advancedReports: false,
        sterilisationTracking: false,
        equipmentManagement: false,
        multiBranchManagement: false,
        consolidatedFinance: false,
        interBranchTransfers: false,
      },
    },
  );
  assert.equal(
    billingEntitlementsSchema.safeParse({
      maxPatients: -1,
      admin: true,
    }).success,
    false,
  );
});

test("billing ownership is bound to the authenticated clinic membership", () => {
  const userA = "10000000-0000-4000-8000-000000000001";
  const userB = "10000000-0000-4000-8000-000000000002";
  const clinicA = "20000000-0000-4000-8000-000000000001";
  const clinicB = "20000000-0000-4000-8000-000000000002";
  const owner = authorizeClinicMembership(userA, clinicA, {
    userId: userA,
    clinicId: clinicA,
    role: ClinicRole.OWNER,
    active: true,
  });

  assert.equal(
    authorizeClinicRole(owner, [ClinicRole.OWNER]).clinicId,
    clinicA,
  );
  assert.throws(
    () =>
      authorizeClinicMembership(userA, clinicB, {
        userId: userB,
        clinicId: clinicB,
        role: ClinicRole.OWNER,
        active: true,
      }),
    ClinicAccessDeniedError,
  );

  const staff = authorizeClinicMembership(userA, clinicA, {
    userId: userA,
    clinicId: clinicA,
    role: ClinicRole.STAFF,
    active: true,
  });
  assert.throws(
    () => authorizeClinicRole(staff, [ClinicRole.OWNER]),
    ClinicRoleDeniedError,
  );
});

test("three-tier catalogue validates and progressively unlocks modules", () => {
  const solo = billingEntitlementsSchema.parse(
    DENTALFLOW_PLAN_ENTITLEMENTS.solo,
  );
  const professional = billingEntitlementsSchema.parse(
    DENTALFLOW_PLAN_ENTITLEMENTS.professional,
  );
  const enterprise = billingEntitlementsSchema.parse(
    DENTALFLOW_PLAN_ENTITLEMENTS.enterprise,
  );

  assert.equal(solo.maxDentists, 1);
  assert.equal(solo.maxStaff, 2);
  assert.equal(solo.features.fullInsuranceClaims, false);
  assert.equal(professional.maxDentists, 5);
  assert.equal(professional.features.fullInsuranceClaims, true);
  assert.equal(professional.features.publicBooking, true);
  assert.equal(professional.features.multiBranchManagement, false);
  assert.equal(enterprise.maxBranches, 3);
  assert.equal(enterprise.features.multiBranchManagement, true);
  assert.equal(enterprise.features.interBranchTransfers, true);
});

test("renewal uses the scheduled upgrade or downgrade price only at the provider-confirmed boundary", () => {
  for (const amountMinor of [49900, 99900, 1499900]) {
    const pending = { providerPlanId: "plan_next", amountMinor };
    assert.equal(
      effectiveRenewalPlan(pending, baseTime, "plan_next", baseTime)
        ?.amountMinor,
      amountMinor,
    );
    assert.equal(
      effectiveRenewalPlan(
        pending,
        baseTime,
        "plan_next",
        new Date(+baseTime - 1),
      ),
      null,
    );
    assert.equal(
      effectiveRenewalPlan(pending, baseTime, "plan_old", baseTime),
      null,
    );
    assert.equal(
      effectiveRenewalPlan(pending, null, "plan_next", baseTime),
      null,
    );
    assert.equal(
      effectiveRenewalPlan(pending, baseTime, "plan_next", null),
      null,
    );
    assert.equal(
      effectiveRenewalPlan({ providerPlanId: null }, baseTime, null, baseTime),
      null,
    );
  }
});

test("an unpaid checkout waits for a captured charge before granting paid or grace access", () => {
  const initial = snapshot();
  for (const [eventType, providerStatus] of [
    ["subscription.authenticated", "authenticated"],
    ["subscription.activated", "active"],
    ["subscription.updated", "active"],
    ["subscription.pending", "pending"],
    ["subscription.halted", "halted"],
    ["subscription.resumed", "active"],
  ]) {
    const event = { eventType, providerStatus, eventCreatedAt: baseTime };
    assert.equal(
      nextBillingSubscriptionState(initial, event, 7, false),
      initial,
    );
  }
  const next = nextBillingSubscriptionState(
    initial,
    {
      eventType: "subscription.charged",
      providerStatus: "active",
      eventCreatedAt: baseTime,
    },
    7,
    true,
  );
  assert.equal(next.status, BillingSubscriptionStatus.ACTIVE);
  const cancelled = nextBillingSubscriptionState(
    initial,
    {
      eventType: "subscription.cancelled",
      providerStatus: "cancelled",
      eventCreatedAt: baseTime,
    },
    7,
    false,
  );
  assert.equal(cancelled.status, BillingSubscriptionStatus.CANCELLED);
});

test("provider-linked active access requires payment evidence and a future period", () => {
  const paid = {
    ...snapshot({
      status: BillingSubscriptionStatus.ACTIVE,
      currentPeriodEnd: new Date(baseTime.getTime() + 60_000),
    }),
    providerSubscriptionId: "sub_synthetic",
    payments: [{ id: "synthetic-captured-payment" }],
  };

  assert.equal(canUsePaidEntitlements(paid, baseTime), true);
  assert.equal(
    canUsePaidEntitlements({ ...paid, payments: [] }, baseTime),
    false,
  );
  assert.equal(
    canUsePaidEntitlements({ ...paid, payments: undefined }, baseTime),
    false,
  );
  assert.equal(
    canUsePaidEntitlements({ ...paid, currentPeriodEnd: null }, baseTime),
    false,
  );
  assert.equal(canUsePaidEntitlements(paid, paid.currentPeriodEnd!), false);
});

test("provider-linked grace access requires a prior successful payment", () => {
  const graceUntil = new Date(baseTime.getTime() + 60_000);
  for (const status of [
    BillingSubscriptionStatus.PAST_DUE,
    BillingSubscriptionStatus.GRACE_PERIOD,
  ]) {
    const paid = {
      ...snapshot({ status, graceUntil }),
      providerSubscriptionId: "sub_synthetic",
      payments: [{ id: "synthetic-captured-payment" }],
    };
    assert.equal(canUsePaidEntitlements(paid, baseTime), true);
    assert.equal(
      canUsePaidEntitlements({ ...paid, payments: [] }, baseTime),
      false,
    );
    assert.equal(
      canUsePaidEntitlements({ ...paid, payments: undefined }, baseTime),
      false,
    );
    assert.equal(canUsePaidEntitlements(paid, graceUntil), false);
  }
});

test("renewal recovery requires a charge and allows a same-second capture", () => {
  const failed = snapshot({
    status: BillingSubscriptionStatus.PAST_DUE,
    graceUntil: new Date(+baseTime + 60_000),
    lastProviderEventCreatedAt: baseTime,
  });
  const active = {
    eventType: "subscription.updated",
    providerStatus: "active",
    eventCreatedAt: new Date(+baseTime + 1_000),
  };
  assert.equal(nextBillingSubscriptionState(failed, active, 7, true), failed);

  const charge = {
    ...active,
    eventType: "subscription.charged",
    eventCreatedAt: baseTime,
  };
  assert.equal(nextBillingSubscriptionState(failed, charge, 7, false), failed);
  const recovered = nextBillingSubscriptionState(failed, charge, 7, true);
  assert.equal(recovered.status, BillingSubscriptionStatus.ACTIVE);
  assert.equal(recovered.graceUntil, null);
});

test("a final cancellation cannot be reopened by a later captured charge", () => {
  const cancelled = snapshot({
    status: BillingSubscriptionStatus.CANCELLED,
    lastProviderEventCreatedAt: baseTime,
  });
  const charge = {
    eventType: "subscription.charged",
    providerStatus: "active",
    eventCreatedAt: new Date(+baseTime + 1_000),
  };
  assert.equal(
    nextBillingSubscriptionState(cancelled, charge, 7, true),
    cancelled,
  );
});

test("invalid timestamps cannot authorize renewal or advance a webhook watermark", () => {
  const invalid = new Date(Number.NaN);
  const pending = { providerPlanId: "plan_next" };
  assert.equal(canApplyRazorpayEvent(null, invalid), false);
  assert.equal(canApplyRazorpayEvent(invalid, baseTime), false);
  assert.equal(
    effectiveRenewalPlan(pending, invalid, "plan_next", baseTime),
    null,
  );
  assert.equal(
    effectiveRenewalPlan(pending, baseTime, "plan_next", invalid),
    null,
  );
});

test("same-second cancellation wins over a capture in either delivery order", () => {
  const current = snapshot({ status: BillingSubscriptionStatus.ACTIVE });
  const charge = {
    eventType: "subscription.charged",
    providerStatus: "active",
    eventCreatedAt: baseTime,
  };
  for (const eventType of ["subscription.cancelled", "subscription.updated"]) {
    const cancellation = {
      eventType,
      providerStatus: "cancelled",
      eventCreatedAt: baseTime,
    };
    for (const [first, second] of [
      [charge, cancellation],
      [cancellation, charge],
    ]) {
      const intermediate = nextBillingSubscriptionState(
        current,
        first,
        7,
        true,
      );
      const final = nextBillingSubscriptionState(intermediate, second, 7, true);
      assert.equal(final.status, BillingSubscriptionStatus.CANCELLED);
      assert.equal(canUsePaidEntitlements(final, baseTime), false);
    }
    const later = snapshot({
      status: BillingSubscriptionStatus.ACTIVE,
      lastProviderEventCreatedAt: new Date(+baseTime + 1_000),
    });
    assert.equal(
      nextBillingSubscriptionState(later, cancellation, 7, true),
      later,
    );
  }
});

test("an active status notice cannot consume the same-second renewal capture", () => {
  const active = snapshot({ status: BillingSubscriptionStatus.ACTIVE });
  const notice = {
    eventType: "subscription.updated",
    providerStatus: "active",
    eventCreatedAt: baseTime,
  };
  const notified = nextBillingSubscriptionState(active, notice, 7, true);
  const charge = { ...notice, eventType: "subscription.charged" };
  // Returning the original object signals that the webhook must skip the period write.
  assert.notEqual(
    nextBillingSubscriptionState(notified, charge, 7, true),
    notified,
  );
  assert.equal(
    nextBillingSubscriptionState(notified, charge, 7, false),
    notified,
  );
  const paused = snapshot({
    status: BillingSubscriptionStatus.PAUSED,
    lastProviderEventCreatedAt: baseTime,
  });
  assert.equal(nextBillingSubscriptionState(paused, charge, 7, true), paused);
});

test("a completed mandate cannot regain access from later billing notifications", () => {
  for (const [eventType, providerStatus] of [
    ["subscription.completed", "completed"],
    ["subscription.updated", "completed"],
    ["subscription.updated", "expired"],
  ]) {
    const terminal = nextBillingSubscriptionState(
      snapshot({
        status: BillingSubscriptionStatus.ACTIVE,
        currentPeriodEnd: new Date(+baseTime + 86_400_000),
      }),
      { eventType, providerStatus, eventCreatedAt: baseTime },
      7,
      true,
    );
    assert.equal(terminal.status, BillingSubscriptionStatus.EXPIRED);
    for (const [type, status] of [
      ["subscription.pending", "pending"],
      ["subscription.halted", "halted"],
      ["subscription.charged", "active"],
      ["subscription.updated", "active"],
    ]) {
      const later = new Date(+baseTime + 1_000);
      const next = nextBillingSubscriptionState(
        terminal,
        { eventType: type, providerStatus: status, eventCreatedAt: later },
        7,
        true,
      );
      assert.equal(canUsePaidEntitlements(next, later), false);
      assert.equal(next, terminal);
    }
  }
});

test("a pause and resume cannot restart an expired payment grace window", () => {
  const deadline = new Date(+baseTime + 7 * 86_400_000);
  const failed = snapshot({
    status: BillingSubscriptionStatus.PAST_DUE,
    lastProviderEventCreatedAt: baseTime,
    graceUntil: deadline,
  });
  const transition = (
    current: typeof failed,
    eventType: string,
    providerStatus: string,
    offset: number,
  ) =>
    nextBillingSubscriptionState(
      current,
      {
        eventType,
        providerStatus,
        eventCreatedAt: new Date(+deadline + offset),
      },
      7,
      true,
    );
  const paused = transition(failed, "subscription.paused", "paused", 1000);
  const resumed = transition(paused, "subscription.resumed", "active", 2000);
  const retry = transition(resumed, "subscription.pending", "pending", 3000);
  assert.equal(retry.graceUntil, deadline);
  assert.equal(
    canUsePaidEntitlements(retry, new Date(+deadline + 4000)),
    false,
  );
  const paid = transition(retry, "subscription.charged", "active", 5000);
  assert.equal(paid.status, BillingSubscriptionStatus.ACTIVE);
  assert.equal(paid.graceUntil, null);
});
