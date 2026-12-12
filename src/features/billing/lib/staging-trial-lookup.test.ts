import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { DENTALFLOW_COMMERCIAL_PLANS } from "./billing-commercial-plans";
import { confirmStagingTrial } from "./staging-trial-lookup";
import { buildTrialConsent, trialAuthorizationDeadline } from "./trial-consent";

const staging = {
  DENTALFLOW_AUTOPAY_TRIALS_ENABLED: "true",
  VERCEL_ENV: "preview",
  NEXT_PUBLIC_SUPABASE_URL: "https://zlloccntplmjtmqpntiy.supabase.co",
  DATABASE_URL:
    "postgresql://postgres.zlloccntplmjtmqpntiy@fixture.pooler.supabase.com:6543/postgres",
  RAZORPAY_KEY_ID: "rzp_test_fixture",
};

function setup(t: TestContext) {
  const saved = { ...process.env };
  Object.assign(process.env, staging);
  t.after(() => {
    for (const key of Object.keys(staging)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-12T06:00:00Z"),
  });
}

function fixture(index = 0) {
  const plan = {
    ...DENTALFLOW_COMMERCIAL_PLANS[index],
    id: "20000000-0000-4000-8000-000000000001",
    version: 1,
    currency: "INR",
    providerPlanId: "plan_fixture",
  };
  const now = new Date();
  const consent = {
    ...buildTrialConsent(plan, trialAuthorizationDeadline(now)),
    subscriptionId: "30000000-0000-4000-8000-000000000001",
  };
  const row = {
    id: consent.subscriptionId,
    clinicId: "clinic",
    status: "CHECKOUT_PENDING",
    trialStartedAt: null,
    cancelAtPeriodEnd: false,
    lastProviderEventCreatedAt: null,
    providerSubscriptionId: "sub_fixture",
    providerCheckoutAttemptedAt: now,
    checkoutExpiresAt: new Date(consent.checkoutExpiresAt),
    updatedAt: now,
    trialEndsAt: new Date(consent.firstChargeAt),
    planVersion: plan,
  };
  const remote = {
    id: row.providerSubscriptionId,
    status: "authenticated",
    quantity: 1,
    paid_count: 0,
    plan_id: plan.providerPlanId,
    start_at: consent.firstChargeAt / 1000,
    expire_by: consent.checkoutExpiresAt / 1000,
    has_scheduled_changes: false,
    notes: {
      clinic_id: row.clinicId,
      local_subscription_id: row.id,
      plan_code: plan.code,
      plan_version: "1",
    },
  };
  const membership = {
    memberships: {
      some: { userId: "owner", role: "OWNER", active: true, revokedAt: null },
    },
  };
  let writes = 0;
  let lookups = 0;
  const db = {
    clinicSubscription: {
      async findFirst({ where }: { where: unknown }) {
        assert.deepEqual(where, { clinicId: "clinic", clinic: membership });
        return { ...row };
      },
      async updateMany({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: unknown;
      }) {
        assert.deepEqual(where.clinic, membership);
        assert.equal(where.id, row.id);
        assert.equal(where.clinicId, "clinic");
        assert.equal(where.providerSubscriptionId, remote.id);
        assert.equal(where.trialStartedAt, null);
        assert.equal(where.lastProviderEventCreatedAt, null);
        assert.equal(where.updatedAt, now);
        assert.deepEqual(where.payments, { none: {} });
        assert.deepEqual(data, {
          status: "TRIALING",
          trialStartedAt: new Date(),
        });
        if (row.status !== where.status) return { count: 0 };
        row.status = "TRIALING";
        writes++;
        return { count: 1 };
      },
    },
    billingTrialClaim: {
      async findUnique({ where }: { where: unknown }) {
        assert.deepEqual(where, { ownerId: "owner", clinicId: "clinic" });
        return { consent };
      },
    },
  } as unknown as Parameters<typeof confirmStagingTrial>[0];
  const check = (payload: unknown = remote, duringLookup?: () => void) =>
    confirmStagingTrial(db, "clinic", "owner", async (id) => {
      assert.equal(id, remote.id);
      lookups++;
      duringLookup?.();
      return payload;
    });
  return { check, remote, consent, row, counts: () => [lookups, writes] };
}

test("all six authenticated Test Mode mandates can start only one trial without a payment or event write", async (t) => {
  setup(t);
  for (let index = 0; index < DENTALFLOW_COMMERCIAL_PLANS.length; index++) {
    const f = fixture(index);
    assert.equal(await f.check(), true);
    assert.equal(await f.check(), false);
    assert.deepEqual(f.counts(), [1, 1]);
  }
});

test("live keys, a different project, disabled trials and a mismatched claim stop before provider access", async (t) => {
  setup(t);
  const f = fixture();
  for (const override of [
    { VERCEL_ENV: "production" },
    { RAZORPAY_KEY_ID: "rzp_live_fixture" },
    { DATABASE_URL: "postgresql://localhost/other" },
    { DENTALFLOW_AUTOPAY_TRIALS_ENABLED: "false" },
  ]) {
    Object.assign(process.env, staging, override);
    assert.equal(await f.check(), false);
  }
  Object.assign(process.env, staging);
  f.consent.amountMinor++;
  assert.equal(await f.check(), false);
  assert.deepEqual(f.counts(), [0, 0]);
});

test("a mismatched identity, schedule, status or payment never unlocks the clinic", async (t) => {
  setup(t);
  const f = fixture();
  for (const change of [
    { id: "sub_other" },
    { plan_id: "plan_other" },
    { status: "created" },
    { status: "active" },
    { status: "cancelled" },
    { paid_count: 1 },
    { quantity: 2 },
    { has_scheduled_changes: true },
    { start_at: f.remote.start_at + 1 },
    { expire_by: f.remote.expire_by + 1 },
    { charge_at: f.remote.start_at - 1 },
    ...Object.keys(f.remote.notes).map((key) => ({
      notes: { ...f.remote.notes, [key]: "wrong" },
    })),
  ])
    assert.equal(await f.check({ ...f.remote, ...change }), false);
  assert.equal(f.counts()[1], 0);
});

test("a concurrent cancellation or a deadline crossed during the lookup fails closed", async (t) => {
  setup(t);
  const cancelled = fixture();
  assert.equal(
    await cancelled.check(cancelled.remote, () => {
      cancelled.row.status = "CANCELLED";
    }),
    false,
  );
  assert.deepEqual(cancelled.counts(), [1, 0]);
  const late = fixture();
  assert.equal(
    await late.check(late.remote, () =>
      t.mock.timers.setTime(late.consent.checkoutExpiresAt + 1000),
    ),
    false,
  );
  assert.equal(await late.check(), false);
  assert.deepEqual(late.counts(), [1, 0]);
});
