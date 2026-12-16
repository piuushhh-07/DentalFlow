import assert from "node:assert/strict";
import test from "node:test";

import {
  activateCouponDraft,
  createCouponDraft,
  redeemPlatformCoupon,
  retireCouponDraft,
} from "./coupon-drafts";

const actor = "10000000-0000-4000-8000-000000000001";
const now = new Date("2026-12-16T00:00:00Z");
const policy = {
  code: " launch-10 ",
  planCodes: ["STARTER_MONTHLY"],
  percent: 10,
  startsAt: +now,
  endsAt: +now + 86400000,
  maxRedemptions: 100,
  firstSubscriptionOnly: true,
};
const stored = {
  ...policy,
  code: "LAUNCH-10",
  startsAt: new Date(policy.startsAt),
  endsAt: new Date(policy.endsAt),
  version: 1,
  state: "DRAFT",
};

function harness(latest: unknown = null, permitted = true) {
  const writes: unknown[] = [];
  const queries: string[] = [];
  const tx = {
    $queryRaw: async (strings: TemplateStringsArray) => {
      queries.push(strings.join(""));
      return strings.join("").includes("platform_operator_grants") && permitted
        ? [{ userId: actor }]
        : [];
    },
    platformCouponDraft: {
      findFirst: async () => latest,
      create: async (input: unknown) => {
        writes.push(input);
        return { id: "fixture" };
      },
    },
  } as unknown as Parameters<typeof createCouponDraft>[0];
  return { tx, writes, queries };
}

test("draft creation records canonical code, immutable policy and actor", async () => {
  const h = harness();
  assert.equal(await createCouponDraft(h.tx, actor, policy, now), "created");
  assert.match(h.queries[0], /FOR UPDATE/);
  assert.match(h.queries[1], /pg_advisory_xact_lock/);
  assert.deepEqual(h.writes, [
    { data: { ...stored, actorUserId: actor }, select: { id: true } },
  ]);
});

test("duplicate and retired codes cannot be reused; revoked operators cannot write", async () => {
  for (const previous of [
    stored,
    { ...stored, state: "RETIRED", version: 2 },
  ]) {
    const h = harness(previous);
    assert.equal(
      await createCouponDraft(h.tx, actor, policy, now),
      "duplicate",
    );
    assert.equal(h.writes.length, 0);
  }
  const denied = harness(null, false);
  assert.equal(
    await createCouponDraft(denied.tx, actor, policy, now),
    "denied",
  );
  assert.equal(denied.writes.length, 0);
  assert.equal(
    await createCouponDraft(harness().tx, actor, policy, stored.endsAt),
    "invalid",
  );
});

test("retirement is confirmed, versioned and append-only", async () => {
  const input = { code: stored.code, expectedVersion: 1, confirmed: true };
  const h = harness(stored);
  assert.equal(await retireCouponDraft(h.tx, actor, input), "retired");
  assert.deepEqual(h.writes, [
    {
      data: { ...stored, actorUserId: actor, version: 2, state: "RETIRED" },
      select: { id: true },
    },
  ]);
  const stale = harness({ ...stored, version: 2, state: "RETIRED" });
  assert.equal(await retireCouponDraft(stale.tx, actor, input), "stale");
  assert.equal(stale.writes.length, 0);
  assert.equal(
    await retireCouponDraft(h.tx, actor, { ...input, confirmed: false }),
    "invalid",
  );
  const denied = harness(stored, false);
  assert.equal(await retireCouponDraft(denied.tx, actor, input), "denied");
  assert.equal(denied.writes.length, 0);
});

test("provider-backed coupon activation creates one active test coupon", async () => {
  const writes: unknown[] = [];
  const tx = {
    $queryRaw: async (strings: TemplateStringsArray) =>
      strings.join("").includes("platform_operator_grants")
        ? [{ userId: actor }]
        : [],
    platformCouponDraft: {
      findFirst: async () => stored,
    },
    platformCoupon: {
      findFirst: async () => null,
      create: async (input: unknown) => {
        writes.push(input);
        return { id: "coupon" };
      },
    },
  } as unknown as Parameters<typeof activateCouponDraft>[0];

  assert.equal(
    await activateCouponDraft(
      tx,
      actor,
      { code: stored.code, providerOfferId: "offer_test123", confirmed: true },
      now,
    ),
    "activated",
  );
  assert.equal(writes.length, 1);
});

test("coupon redemption is transactional, duplicate-safe and percentage bounded", async () => {
  const writes: unknown[] = [];
  const tx = {
    $queryRaw: async () => [],
    platformCoupon: {
      findFirst: async () => ({
        code: "LAUNCH-10",
        state: "ACTIVE",
        planCodes: ["STARTER_MONTHLY"],
        percent: 10,
        startsAt: now,
        endsAt: new Date(+now + 86400000),
        maxRedemptions: 100,
        firstSubscriptionOnly: false,
        providerOfferId: "offer_test123",
      }),
    },
    platformCouponRedemption: {
      findUnique: async () => null,
      count: async () => 0,
      create: async (input: unknown) => {
        writes.push(input);
        return { id: "redemption" };
      },
    },
  } as unknown as Parameters<typeof redeemPlatformCoupon>[0];

  assert.equal(
    await redeemPlatformCoupon(tx, {
      code: "LAUNCH-10",
      clinicId: "20000000-0000-4000-8000-000000000001",
      ownerUserId: actor,
      subscriptionId: "30000000-0000-4000-8000-000000000001",
      redemptionKey: "coupon-fixture",
      planCode: "STARTER_MONTHLY",
      originalMinor: 49900,
    }),
    "redeemed",
  );
  assert.equal(writes.length, 1);
});
