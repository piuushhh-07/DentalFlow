import assert from "node:assert/strict";
import test from "node:test";
import {
  matchesCapturedCharge,
  selectEvidencePlan,
  verifyActiveAutoPayEvidence,
  verifyEvidenceCaptureCount,
  verifyChargePeriod,
  verifyProviderCapturedCharge,
  verifyProcessedAuthorization,
  verifyProcessedCancellation,
  verifyProcessedCharge,
  verifyTrialCancellation,
  verifyTrialSchedule,
} from "./staging-charge-evidence";

test("only an immediate, matching, unpaid trial cancellation counts", () => {
  const trialStartedAt = new Date("2026-12-14T06:30:00Z");
  const firstChargeAt = Date.parse("2026-12-21T06:40:00Z");
  const providerId = "sub_fixture";
  const planId = "plan_fixture";
  const expected = { providerId, planId, trialStartedAt, firstChargeAt };
  const local = {
    status: "CANCELLED",
    providerSubscriptionId: providerId,
    cancelAtPeriodEnd: false,
    cancelledAt: new Date(firstChargeAt - 1),
  };
  const remote = {
    id: providerId,
    plan_id: planId,
    status: "cancelled",
    paid_count: 0,
  };
  verifyTrialCancellation(expected, local, remote);
  for (const change of [
    { status: "TRIALING" },
    { providerSubscriptionId: "sub_other" },
    { cancelAtPeriodEnd: true },
    { cancelledAt: null },
    { cancelledAt: new Date(+trialStartedAt - 1) },
    { cancelledAt: new Date(firstChargeAt) },
  ]) {
    assert.throws(() =>
      verifyTrialCancellation(expected, { ...local, ...change }, remote),
    );
  }
  for (const change of [
    { id: "sub_other" },
    { plan_id: "plan_other" },
    { status: "authenticated" },
    { paid_count: 1 },
    { paid_count: undefined },
  ]) {
    assert.throws(() =>
      verifyTrialCancellation(expected, local, { ...remote, ...change }),
    );
  }
});

test("a captured charge must match the subscription, plan, receipt, amount and currency", () => {
  const subscription = { id: "sub_fixture", planId: "plan_fixture" };
  const payment = {
    id: "pay_fixture",
    status: "captured",
    amount: 49900,
    currency: "INR",
    invoiceId: "inv_fixture",
  };
  const receipt = {
    providerPaymentId: payment.id,
    providerInvoiceId: payment.invoiceId,
    amountMinor: payment.amount,
    currency: payment.currency,
  };
  const matches = (payload: unknown) =>
    matchesCapturedCharge(payload, subscription, receipt);
  assert.ok(matches({ subscription, payment }));
  for (const payload of [
    null,
    { subscription },
    { subscription: { ...subscription, id: "sub_other" }, payment },
    { subscription: { id: subscription.id }, payment },
    { subscription: { ...subscription, planId: null }, payment },
    { subscription: { ...subscription, planId: "plan_other" }, payment },
    ...[
      { id: "pay_other" },
      { status: "authorized" },
      { amount: 99900 },
      { currency: "USD" },
      { invoiceId: "inv_other" },
      { invoiceId: null },
      { invoiceId: undefined },
    ].map((change) => ({ subscription, payment: { ...payment, ...change } })),
  ])
    assert.equal(matches(payload), false);
});

test("a charge must cover a valid period starting at the scheduled boundary", () => {
  const start = "2026-12-20T10:00:00.000Z";
  const end = "2027-01-20T10:00:00.000Z";
  const expected = Date.parse(start);
  const payload = { subscription: { currentStart: start, currentEnd: end } };
  assert.deepEqual(verifyChargePeriod(payload, expected), {
    start: expected,
    end: Date.parse(end),
  });
  assert.throws(
    () => verifyChargePeriod(payload, expected - 1000),
    /scheduled boundary/,
  );
  assert.throws(
    () => verifyChargePeriod(payload, expected + 1000),
    /scheduled boundary/,
  );
  assert.throws(
    () =>
      verifyChargePeriod(
        { subscription: { currentStart: start, currentEnd: null } },
        expected,
      ),
    /valid billing period/,
  );
  assert.throws(
    () =>
      verifyChargePeriod(
        { subscription: { currentStart: start, currentEnd: start } },
        expected,
      ),
    /end after/,
  );
});

test("AutoPay evidence rejects refunded, mismatched and incomplete provider captures", () => {
  const receipt = {
    providerPaymentId: "pay_fixture",
    providerInvoiceId: "inv_fixture",
    amountMinor: 49900,
    currency: "INR",
  };
  const remote = {
    id: receipt.providerPaymentId,
    entity: "payment",
    amount: receipt.amountMinor,
    currency: receipt.currency,
    invoice_id: receipt.providerInvoiceId,
    status: "captured",
    captured: true,
    amount_refunded: 0,
  };
  verifyProviderCapturedCharge(receipt, remote);
  for (const change of [
    { invoice_id: "inv_other" },
    { invoice_id: null },
    { invoice_id: undefined },
    { amount_refunded: 1 },
    { amount_refunded: undefined },
    { status: "refunded" },
    { captured: false },
    { amount: 1 },
    { currency: "USD" },
    { id: "pay_other" },
  ]) {
    assert.throws(
      () => verifyProviderCapturedCharge(receipt, { ...remote, ...change }),
      /does not match the unrefunded receipt/,
    );
  }
});

test("captured AutoPay evidence requires active access and the matching clinic mandate", () => {
  const now = Date.parse("2026-12-21T00:00:00Z");
  const local = {
    status: "ACTIVE",
    currentPeriodEnd: new Date(now + 86_400_000),
  };
  const expected = { clinicId: "clinic", subscriptionId: "subscription" };
  const remote = {
    status: "active",
    notes: { clinic_id: "clinic", local_subscription_id: "subscription" },
  };
  verifyActiveAutoPayEvidence(local, remote, expected, now);
  for (const change of [
    { status: "PAST_DUE" },
    { currentPeriodEnd: null },
    { currentPeriodEnd: new Date(now) },
  ]) {
    assert.throws(() =>
      verifyActiveAutoPayEvidence(
        { ...local, ...change },
        remote,
        expected,
        now,
      ),
    );
  }
  for (const change of [
    { status: "cancelled" },
    { notes: { ...remote.notes, clinic_id: "other" } },
    { notes: { ...remote.notes, local_subscription_id: "other" } },
  ]) {
    assert.throws(() =>
      verifyActiveAutoPayEvidence(
        local,
        { ...remote, ...change },
        expected,
        now,
      ),
    );
  }
});

test("evidence selects exactly one of the six commercial plan variants", () => {
  for (const [code, amount] of [
    ["STARTER_MONTHLY", 49900],
    ["STARTER_ANNUAL", 499900],
    ["PROFESSIONAL_MONTHLY", 99900],
    ["PROFESSIONAL_ANNUAL", 999900],
    ["CLINIC_PLUS_MONTHLY", 149900],
    ["CLINIC_PLUS_ANNUAL", 1499900],
  ] as const) {
    assert.equal(selectEvidencePlan(code, code).amountMinor, amount);
  }
  assert.throws(() => selectEvidencePlan("STARTER_MONTHLY", "STARTER_ANNUAL"));
  assert.throws(() => selectEvidencePlan("unknown", "unknown"));
});

test("cancellation, first capture and renewal evidence are distinct", () => {
  verifyEvidenceCaptureCount("cancellation", [], 0);
  verifyEvidenceCaptureCount("first", ["pay_1"], 1);
  verifyEvidenceCaptureCount("renewal", ["pay_1", "pay_2"], 2);
  assert.throws(() => verifyEvidenceCaptureCount("cancellation", ["pay_1"], 1));
  assert.throws(() => verifyEvidenceCaptureCount("first", [], 0));
  assert.throws(() => verifyEvidenceCaptureCount("first", ["a", "b"], 2));
  assert.throws(() => verifyEvidenceCaptureCount("renewal", ["a"], 1));
  assert.throws(() => verifyEvidenceCaptureCount("renewal", ["a", "a"], 2));
  assert.throws(() => verifyEvidenceCaptureCount("renewal", ["a", "b"], 1));
});

test("cancellation evidence requires one matching processed event before the fee", () => {
  const start = new Date("2026-12-18T10:00:00Z");
  const firstChargeAt = +start + 7 * 86_400_000;
  const expected = {
    providerId: "sub_fixture",
    planId: "plan_fixture",
    trialStartedAt: start,
    firstChargeAt,
  };
  const event = {
    eventType: "subscription.cancelled",
    status: "PROCESSED",
    attemptCount: 1,
    eventCreatedAt: new Date(+start + 1_000),
    receivedAt: new Date(+start + 2_000),
    processedAt: new Date(+start + 3_000),
    processingStartedAt: null,
    payload: {
      eventType: "subscription.cancelled",
      subscription: {
        id: expected.providerId,
        planId: expected.planId,
        status: "cancelled",
      },
    },
  };
  verifyProcessedCancellation([event], expected);
  assert.throws(() => verifyProcessedCancellation([], expected));
  assert.throws(() => verifyProcessedCancellation([event, event], expected));
  for (const change of [
    { eventType: "subscription.authenticated" },
    { status: "FAILED" },
    { attemptCount: 0 },
    { attemptCount: 1.5 },
    { eventCreatedAt: new Date(+start - 1) },
    { eventCreatedAt: new Date(firstChargeAt) },
    { processedAt: null },
    { processedAt: new Date(+start + 1_500) },
    { processingStartedAt: start },
    { payload: { ...event.payload, eventType: "subscription.charged" } },
    ...[
      { id: "sub_other" },
      { planId: "plan_other" },
      { status: "active" },
    ].map((change) => ({
      payload: {
        ...event.payload,
        subscription: { ...event.payload.subscription, ...change },
      },
    })),
  ]) {
    assert.throws(() =>
      verifyProcessedCancellation([{ ...event, ...change }], expected),
    );
  }
});

test("all evidence phases require a scheduled seven-day trial and signed authorization record", () => {
  const deadline = Date.parse("2026-12-20T10:15:00Z");
  const firstChargeAt = deadline + 7 * 86_400_000;
  const consent = { checkoutExpiresAt: deadline, firstChargeAt };
  const local = {
    status: "ACTIVE",
    providerSubscriptionId: "sub_fixture",
    providerCheckoutAttemptedAt: new Date(deadline - 15 * 60_000),
    checkoutExpiresAt: new Date(deadline),
    trialStartedAt: new Date(deadline - 60_000),
    trialEndsAt: new Date(firstChargeAt),
  };
  const planId = "plan_fixture";
  const event = {
    eventType: "subscription.authenticated",
    status: "PROCESSED",
    attemptCount: 1,
    eventCreatedAt: new Date(deadline - 60_000),
    receivedAt: new Date(deadline - 58_000),
    processedAt: new Date(deadline - 57_000),
    processingStartedAt: null,
    payload: {
      eventType: "subscription.authenticated",
      subscription: { id: "sub_fixture", planId, status: "authenticated" },
    },
  };
  verifyTrialSchedule(local, consent);
  verifyProcessedAuthorization([event], local, planId);
  assert.throws(() =>
    verifyTrialSchedule(local, {
      ...consent,
      firstChargeAt: firstChargeAt + 1000,
    }),
  );
  for (const change of [
    { checkoutExpiresAt: null },
    { trialStartedAt: new Date(deadline + 1000) },
    { trialStartedAt: new Date(deadline - 16 * 60_000) },
    { providerCheckoutAttemptedAt: null },
    { providerSubscriptionId: null },
    { trialEndsAt: new Date(firstChargeAt + 1000) },
  ]) {
    assert.throws(() => verifyTrialSchedule({ ...local, ...change }, consent));
  }
  for (const events of [
    [],
    [event, event],
    [{ ...event, status: "FAILED" }],
    [{ ...event, attemptCount: 0 }],
    [{ ...event, processedAt: null }],
    [{ ...event, processingStartedAt: local.trialStartedAt }],
    [{ ...event, eventCreatedAt: new Date(deadline + 1) }],
    [{ ...event, eventCreatedAt: new Date(deadline - 16 * 60_000) }],
    [
      {
        ...event,
        payload: {
          ...event.payload,
          subscription: { ...event.payload.subscription, id: "sub_other" },
        },
      },
    ],
    [
      {
        ...event,
        payload: {
          ...event.payload,
          subscription: { ...event.payload.subscription, planId: "plan_other" },
        },
      },
    ],
    [
      {
        ...event,
        payload: {
          ...event.payload,
          subscription: { ...event.payload.subscription, status: "created" },
        },
      },
    ],
  ]) {
    assert.throws(() => verifyProcessedAuthorization(events, local, planId));
  }
});

test("charge evidence rejects duplicate, early, unprocessed and mismatched records", () => {
  const start = Date.parse("2026-12-27T10:15:00Z");
  const end = Date.parse("2027-01-27T10:15:00Z");
  const expected = { id: "sub_fixture", planId: "plan_fixture" };
  const receipt = {
    providerPaymentId: "pay_fixture",
    providerInvoiceId: "inv_fixture",
    amountMinor: 49900,
    currency: "INR",
  };
  const event = {
    eventType: "subscription.charged",
    status: "PROCESSED",
    attemptCount: 1,
    eventCreatedAt: new Date(start),
    receivedAt: new Date(start + 1000),
    processedAt: new Date(start + 2000),
    processingStartedAt: null,
    payload: {
      eventType: "subscription.charged",
      subscription: {
        ...expected,
        currentStart: new Date(start).toISOString(),
        currentEnd: new Date(end).toISOString(),
      },
      payment: {
        id: receipt.providerPaymentId,
        invoiceId: receipt.providerInvoiceId,
        status: "captured",
        amount: receipt.amountMinor,
        currency: receipt.currency,
      },
    },
  };
  assert.deepEqual(verifyProcessedCharge([event], expected, receipt, start), {
    start,
    end,
  });
  for (const events of [
    [],
    [event, event],
    [{ ...event, eventType: "subscription.activated" }],
    [
      {
        ...event,
        payload: { ...event.payload, eventType: "subscription.activated" },
      },
    ],
    [{ ...event, status: "PROCESSING" }],
    [{ ...event, eventCreatedAt: new Date(start - 1) }],
    [{ ...event, attemptCount: 0 }],
    [{ ...event, processedAt: null }],
    [{ ...event, processedAt: new Date(start - 1000) }],
    [{ ...event, processingStartedAt: new Date(start) }],
    [
      {
        ...event,
        payload: {
          ...event.payload,
          payment: { ...event.payload.payment, amount: 99900 },
        },
      },
    ],
  ]) {
    assert.throws(() =>
      verifyProcessedCharge(events, expected, receipt, start),
    );
  }
});
