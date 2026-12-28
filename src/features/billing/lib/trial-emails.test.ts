import assert from "node:assert/strict";
import test from "node:test";
import { subscriptionEmailIntent } from "./billing-email-intent";
import {
  billingLink,
  resolveBillingDelivery,
} from "./billing-delivery-recipient";
import { enqueueClinicBillingNotifications } from "./billing-notification-queue";

const scope = {
  clinicId: "00000000-0000-4000-8000-000000000001",
  subscriptionId: "00000000-0000-4000-8000-000000000002",
};
const day = 86_400_000;
const start = new Date("2026-03-06T12:00:00Z");
const at = (ms: number) => new Date(+start + ms);
const trial = {
  id: scope.subscriptionId,
  status: "TRIALING",
  providerSubscriptionId: null,
  checkoutExpiresAt: null,
  providerCheckoutAttemptedAt: null,
  trialStartedAt: start,
  trialEndsAt: at(7 * day),
  currentPeriodEnd: null,
  graceUntil: null,
  cancelAtPeriodEnd: false,
  pendingPlanVersion: null,
  planVersion: { amountMinor: 49900, currency: "INR" },
  payments: [],
  clinic: { timeZone: "America/New_York" },
};
const intentAt = (ms: number) =>
  subscriptionEmailIntent(scope, trial, at(ms), trial.clinic.timeZone);
test("trial stages use elapsed UTC hours, local deadline and distinct stable keys", () => {
  assert.equal(intentAt(-1), null);
  assert.match(intentAt(0)!.key, /:TRIAL_WELCOME:/);
  assert.match(intentAt(0)!.text, /8:00:00 am (?:EDT|GMT-4)/i);
  assert.equal(intentAt(day), null);
  assert.equal(intentAt(4 * day - 1), null);
  assert.match(intentAt(4 * day)!.key, /:TRIAL_END:/);
  assert.equal(intentAt(4 * day)!.key, intentAt(6 * day - 1)!.key);
  assert.match(intentAt(6 * day)!.key, /:TRIAL_END_24H:/);
  assert.equal(intentAt(6 * day)!.key, intentAt(7 * day - 1)!.key);
  assert.match(intentAt(7 * day)!.key, /:TRIAL_EXPIRED:/);
  assert.equal(intentAt(8 * day), null);
  assert.equal(
    new Set([0, 4, 6, 7].map((i) => intentAt(i * day)!.key)).size,
    4,
  );
});
test("trial email eligibility ends on conversion, cancellation or invalid trial", () => {
  for (const change of [
    { status: "ACTIVE" },
    { status: "CANCELLED" },
    { payments: [{ status: "SUCCEEDED" }] },
    { trialEndsAt: at(7 * day + 1) },
    { trialStartedAt: null },
    { providerSubscriptionId: "sub_unverified" },
  ]) {
    for (const ms of [0, 4 * day, 6 * day, 7 * day]) {
      assert.equal(
        subscriptionEmailIntent(scope, { ...trial, ...change }, at(ms)),
        null,
      );
    }
  }
  assert.match(
    subscriptionEmailIntent(
      scope,
      { ...trial, status: "EXPIRED" },
      at(7 * day),
    )!.key,
    /:TRIAL_EXPIRED:/,
  );
});
test("authorized trial preserves first charge warning and a distinct last-day notice", () => {
  const verified = {
    ...trial,
    providerSubscriptionId: "sub_fixture",
    checkoutExpiresAt: start,
    providerCheckoutAttemptedAt: at(-1000),
  };
  assert.match(
    subscriptionEmailIntent(scope, verified, at(4 * day))!.key,
    /:FIRST_CHARGE:/,
  );
  const final = subscriptionEmailIntent(scope, verified, at(6 * day))!;
  assert.match(final.key, /:FIRST_CHARGE_24H:/);
  assert.doesNotMatch(final.text, /No automatic charge/);
});
test("upgrade links use only a configured clean HTTPS origin and scoped clinic id", () => {
  const origin = "https://clinic.example.test";
  assert.equal(
    billingLink(scope.clinicId, origin),
    origin + "/clinic/" + scope.clinicId + "/billing",
  );
  for (const site of [
    undefined,
    "http://clinic.example.test",
    origin + "/evil",
    origin + "?redirect",
    "https://other@clinic.example.test",
    "bad",
  ]) {
    assert.equal(billingLink(scope.clinicId, site), null);
  }
  assert.equal(billingLink("../other", origin), null);
});
test("outbox scans deduplicate per owner and delivery rechecks opt-in and elapsed stage", async () => {
  const keys = new Set<string>();
  const db = {
    clinicSubscription: { findFirst: async () => trial },
    clinicMembership: {
      findMany: async () => [
        { id: "membership", userId: "owner", createdAt: at(-1) },
      ],
    },
    billingPayment: { findFirst: async () => null, findMany: async () => [] },
    billingNotificationDelivery: {
      createMany: async ({
        data,
        skipDuplicates,
      }: {
        data: { intentKey: string }[];
        skipDuplicates: boolean;
      }) => {
        assert.equal(skipDuplicates, true);
        const before = keys.size;
        for (const item of data) keys.add(item.intentKey);
        return { count: keys.size - before };
      },
      findFirst: async () => ({
        ...scope,
        intentKey: Array.from(keys)[0],
        recipientUserId: "owner",
      }),
    },
  } as unknown as Parameters<typeof enqueueClinicBillingNotifications>[0];
  const scan = () =>
    enqueueClinicBillingNotifications(db, scope.clinicId, at(4 * day));
  assert.equal((await scan()).inserted, 1);
  assert.equal((await scan()).inserted, 0);
  const deliver = (preference: unknown, ms: number) =>
    resolveBillingDelivery(
      db,
      {
        id: "delivery",
        clinicId: scope.clinicId,
        processingToken: "synthetic",
        attemptCount: 1,
      },
      async (id) => ({
        id,
        email: "owner@example.test",
        email_confirmed_at: start.toISOString(),
        user_metadata: { dentalflow_trial_emails: preference },
      }),
      () => at(ms),
    );
  for (const pref of [false, undefined, "true"])
    assert.equal(await deliver(pref, 4 * day), null);
  assert.match((await deliver(true, 4 * day))!.text, /trial is ending/i);
  assert.equal(await deliver(true, 6 * day), null);
});
