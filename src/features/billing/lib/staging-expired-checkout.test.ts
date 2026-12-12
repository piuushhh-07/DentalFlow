import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { reconcileExpiredStagingCheckout } from "./staging-expired-checkout";

const staging = {
  DENTALFLOW_AUTOPAY_TRIALS_ENABLED: "true",
  VERCEL_ENV: "preview",
  NEXT_PUBLIC_SUPABASE_URL: "https://zlloccntplmjtmqpntiy.supabase.co",
  DATABASE_URL:
    "postgresql://postgres.zlloccntplmjtmqpntiy@fixture.pooler.supabase.com:6543/postgres",
  RAZORPAY_KEY_ID: "rzp_test_fixture",
};

function fixture(t: TestContext) {
  const saved = { ...process.env };
  Object.assign(process.env, staging);
  t.after(() => {
    for (const key of Object.keys(staging)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });
  const row = {
    id: "reservation",
    status: "CHECKOUT_PENDING",
    providerSubscriptionId: "sub_fixture",
    checkoutExpiresAt: new Date(0),
    providerCheckoutAttemptedAt: new Date(0),
    updatedAt: new Date(0),
    trialStartedAt: null,
    cancelAtPeriodEnd: false,
    lastProviderEventCreatedAt: null,
    planVersion: {
      id: "local-plan",
      providerPlanId: "plan_fixture",
      code: "STARTER",
      version: 1,
    },
  };
  const remote = {
    id: "sub_fixture",
    status: "expired",
    plan_id: "plan_fixture",
    paid_count: 0,
    quantity: 1,
    notes: {
      clinic_id: "clinic",
      local_subscription_id: row.id,
      plan_code: "STARTER",
      plan_version: "1",
    },
  };
  let lookups = 0;
  let writes = 0;
  let allowed = true;
  const db = {
    clinicSubscription: {
      async findFirst() {
        return row;
      },
      async updateMany({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: { status: string; checkoutUrl: null };
      }) {
        assert.equal(where.clinicId, "clinic");
        assert.deepEqual(where.clinic, {
          memberships: {
            some: {
              userId: "owner",
              role: "OWNER",
              active: true,
              revokedAt: null,
            },
          },
        });
        assert.deepEqual(where.payments, { none: {} });
        assert.equal(where.updatedAt, row.updatedAt);
        assert.equal(where.lastProviderEventCreatedAt, null);
        assert.equal(data.checkoutUrl, null);
        assert.deepEqual(Object.keys(data).sort(), ["checkoutUrl", "status"]);
        if (!allowed || row.status !== where.status) return { count: 0 };
        row.status = data.status;
        writes++;
        return { count: 1 };
      },
    },
  } as unknown as Parameters<typeof reconcileExpiredStagingCheckout>[0];
  const check = (payload: unknown = remote) =>
    reconcileExpiredStagingCheckout(db, "clinic", "owner", async (id) => {
      assert.equal(id, remote.id);
      lookups++;
      return payload;
    });
  return {
    row,
    remote,
    check,
    denyWrite: () => {
      allowed = false;
    },
    counts: () => [lookups, writes],
  };
}

test("expired unpaid Test Mode reservation is closed once without claim changes", async (t) => {
  const f = fixture(t);
  assert.equal(await f.check(), true);
  assert.equal(f.row.status, "EXPIRED");
  assert.equal(await f.check(), false);
  assert.deepEqual(f.counts(), [1, 1]);
});

test("cancelled reservation is recorded as cancelled", async (t) => {
  const f = fixture(t);
  assert.equal(await f.check({ ...f.remote, status: "cancelled" }), true);
  assert.equal(f.row.status, "CANCELLED");
});

test("mismatched identity, paid cycles and nonterminal states fail closed", async (t) => {
  const f = fixture(t);
  for (const change of [
    { id: "sub_other" },
    { plan_id: "plan_other" },
    { paid_count: 1 },
    { status: "authenticated" },
    { status: "active" },
    { status: "completed" },
    ...Object.keys(f.remote.notes).map((key) => ({
      notes: { ...f.remote.notes, [key]: "wrong" },
    })),
  ]) {
    assert.equal(await f.check({ ...f.remote, ...change }), false);
  }
  assert.equal(f.counts()[1], 0);
  f.denyWrite();
  assert.equal(await f.check(), false);
  assert.equal(f.counts()[1], 0);
});

test("live environment and open checkout stop before provider lookup", async (t) => {
  const f = fixture(t);
  process.env.RAZORPAY_KEY_ID = "rzp_live_fixture";
  assert.equal(await f.check(), false);
  Object.assign(process.env, staging);
  f.row.checkoutExpiresAt = new Date(Date.now() + 60_000);
  assert.equal(await f.check(), false);
  assert.deepEqual(f.counts(), [0, 0]);
});
