import assert from "node:assert/strict";
import test from "node:test";

import { canUsePaidEntitlements } from "./billing-validation";
import {
  hasCheckoutTracking,
  readClinicSubscriptionAccess,
  subscriptionAccessFields,
} from "./subscription-access";
import { TRIAL_DURATION } from "./trial-window";

const now = new Date("2026-12-12T06:00:00Z");
const deadline = new Date(+now + 600_000);

function fixture(available: boolean) {
  return {
    $queryRaw: async (sql: TemplateStringsArray) => {
      assert.match(sql.join(""), /public\.clinic_subscriptions/);
      assert.match(sql.join(""), /providerCheckoutAttemptedAt/);
      return [{ available }];
    },
    clinicSubscription: {
      findFirst: async ({
        where,
        orderBy,
        select,
      }: {
        where: unknown;
        orderBy: unknown;
        select: Awaited<ReturnType<typeof subscriptionAccessFields>>;
      }) => {
        assert.deepEqual(where, { clinicId: "synthetic" });
        assert.deepEqual(orderBy, [{ createdAt: "desc" }, { id: "desc" }]);
        assert.equal(select.providerCheckoutAttemptedAt, available);
        assert.deepEqual(select.payments.where, { status: "SUCCEEDED" });
        return {
          status: "TRIALING",
          currentPeriodEnd: null,
          graceUntil: null,
          checkoutExpiresAt: deadline,
          trialStartedAt: now,
          trialEndsAt: new Date(+deadline + TRIAL_DURATION),
          providerSubscriptionId: "sub_fixture",
          ...(available ? { providerCheckoutAttemptedAt: now } : {}),
          payments: [],
        };
      },
    },
  } as unknown as Parameters<typeof readClinicSubscriptionAccess>[0];
}

test("a provider trial needs actual attempt evidence on either schema", async () => {
  for (const available of [false, true]) {
    const row = await readClinicSubscriptionAccess(
      fixture(available),
      "synthetic",
    );
    assert.ok(row);
    assert.equal(canUsePaidEntitlements(row, now), available);
  }
});

test("pre-migration reads preserve paid access and still require a captured payment", async () => {
  const row = await readClinicSubscriptionAccess(fixture(false), "synthetic");
  assert.ok(row);
  const paid = {
    ...row,
    status: "ACTIVE" as const,
    currentPeriodEnd: deadline,
  };
  assert.equal(canUsePaidEntitlements(paid, now), false);
  assert.equal(
    canUsePaidEntitlements({ ...paid, payments: [{ id: "paid" }] }, now),
    true,
  );
  assert.equal(
    canUsePaidEntitlements({ ...paid, payments: [{ id: "paid" }] }, deadline),
    false,
  );
});

test("catalog failures are surfaced instead of silently changing eligibility", async () => {
  const db = {
    $queryRaw: () => {
      throw new Error("database unavailable");
    },
  };
  await assert.rejects(hasCheckoutTracking(db), /database unavailable/);
});
