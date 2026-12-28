import assert from "node:assert/strict";
import test from "node:test";
import { enqueueClinicBillingNotifications } from "./billing-notification-queue";

const clinicId = "10000000-0000-4000-8000-000000000001";
const subscriptionId = "20000000-0000-4000-8000-000000000002";
const now = new Date("2026-01-05T10:00:00Z");
const failed = {
  id: "30000000-0000-4000-8000-000000000003",
  clinicId,
  subscriptionId,
  createdAt: now,
  paidAt: null,
  currency: "INR",
  amountMinor: 49900,
  status: "FAILED",
};

async function scan(
  status: string,
  rows: (Omit<typeof failed, "paidAt"> & { paidAt: Date | null })[],
  paidAt: Date | null = null,
) {
  let reads = 0;
  const keys: string[] = [];
  const db = {
    clinicSubscription: {
      findFirst: async () => ({
        id: subscriptionId,
        status,
        planVersion: { currency: "INR", amountMinor: 49900 },
        payments: [],
        currentPeriodEnd: null,
        graceUntil: null,
        cancelledAt: null,
      }),
    },
    clinicMembership: {
      findMany: async () => [
        { id: "membership", userId: "owner", createdAt: new Date(0) },
      ],
    },
    billingPayment: {
      findMany: async () => rows,
      findFirst: async ({ where }: { where: unknown }) => {
        reads++;
        assert.deepEqual(where, {
          clinicId,
          subscriptionId,
          status: "SUCCEEDED",
          paidAt: { not: null },
        });
        return paidAt ? { paidAt } : null;
      },
    },
    billingNotificationDelivery: {
      createMany: async ({
        data,
        skipDuplicates,
      }: {
        data: { intentKey: string }[];
        skipDuplicates: boolean;
      }) => {
        assert.equal(skipDuplicates, true);
        keys.push(...data.map((x) => x.intentKey));
        return { count: data.length };
      },
    },
  } as unknown as Parameters<typeof enqueueClinicBillingNotifications>[0];
  await enqueueClinicBillingNotifications(db, clinicId, now);
  return {
    reads,
    failures: keys.filter((key) => key.includes(":PAYMENT_FAILED:")).length,
    successes: keys.filter((key) => key.includes(":PAYMENT_SUCCEEDED:")).length,
  };
}

test("a normal scan needs no recovery lookup, including a stale failure after activation", async () => {
  for (const status of [
    "ACTIVE",
    "TRIALING",
    "GRACE_PERIOD",
    "PAST_DUE",
    "CANCELLED",
  ])
    assert.equal((await scan(status, [])).reads, 0);
  assert.equal((await scan("ACTIVE", [failed])).reads, 0);
});
test("one scoped recovery read suppresses resolved failures and retains newer ones", async () => {
  for (const status of ["PAST_DUE", "GRACE_PERIOD"]) {
    const earlier = {
      ...failed,
      id: "40000000-0000-4000-8000-000000000004",
      createdAt: new Date(+now - 5000),
    };
    assert.deepEqual(
      await scan(status, [failed, earlier], new Date(+now - 1)),
      { reads: 1, failures: 1, successes: 0 },
    );
    assert.equal((await scan(status, [failed], now)).failures, 0);
    assert.equal((await scan(status, [failed])).failures, 1);
  }
});
test("success-only scans retain the receipt without an extra read", async () => {
  assert.deepEqual(
    await scan("ACTIVE", [{ ...failed, status: "SUCCEEDED", paidAt: now }]),
    { reads: 0, failures: 0, successes: 1 },
  );
});
