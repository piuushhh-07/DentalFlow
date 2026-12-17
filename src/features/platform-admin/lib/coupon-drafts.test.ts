import assert from "node:assert/strict";
import test from "node:test";

import {
  activateCouponDraft,
  createCouponDraft,
  reservePlatformCoupon,
  couponRedemptionKey,
  finalizePlatformCoupon,
  releasePlatformCoupon,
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
    platformCoupon: {
      findFirst: async () => null,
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
    clinicSubscription: {
      findFirst: async () => ({ id: "subscription" }),
    },
    platformCouponRedemption: {
      findUnique: async () => null,
      count: async () => 0,
      create: async (input: unknown) => {
        writes.push(input);
        return { id: "redemption" };
      },
    },
    platformCouponRedemptionTransition: {
      create: async (input: unknown) => {
        writes.push(input);
        return { id: "transition" };
      },
    },
  } as unknown as Parameters<typeof reservePlatformCoupon>[0];

  assert.equal(
    await reservePlatformCoupon(
      tx,
      {
        code: "LAUNCH-10",
        clinicId: "20000000-0000-4000-8000-000000000001",
        ownerUserId: actor,
        subscriptionId: "30000000-0000-4000-8000-000000000001",
        redemptionKey: couponRedemptionKey(
          "20000000-0000-4000-8000-000000000001",
          "30000000-0000-4000-8000-000000000001",
          "LAUNCH-10",
        ),
        planCode: "STARTER_MONTHLY",
        originalMinor: 49900,
      },
      now,
    ),
    "reserved",
  );
  assert.equal(writes.length, 2);
  assert.equal(
    (writes[1] as { data: { status: string; source: string } }).data.status,
    "RESERVED",
  );
  assert.equal(
    (writes[1] as { data: { status: string; source: string } }).data.source,
    "CHECKOUT_RESERVED",
  );
});

test("coupon reservation lifecycle writes immutable status transitions", async () => {
  const transitions: unknown[] = [];
  let state = "RESERVED";
  const tx = {
    platformCouponRedemption: {
      updateMany: async ({
        where,
        data,
      }: {
        where: { status: string };
        data: { status: string };
      }) => {
        if (state !== where.status) return { count: 0 };
        state = data.status;
        return { count: 1 };
      },
      findUnique: async () => ({ id: "redemption" }),
    },
    platformCouponRedemptionTransition: {
      create: async (input: unknown) => {
        transitions.push(input);
      },
    },
  } as unknown as Parameters<typeof finalizePlatformCoupon>[0];

  assert.equal(
    await finalizePlatformCoupon(
      tx,
      "a".repeat(64),
      "30000000-0000-4000-8000-000000000001",
      now,
    ),
    "redeemed",
  );
  await releasePlatformCoupon(tx, "a".repeat(64));
  assert.deepEqual(transitions, [
    {
      data: {
        redemptionId: "redemption",
        status: "REDEEMED",
        source: "PROVIDER_CREATED",
      },
    },
  ]);
});

test("coupon finalization rejects missing, released and foreign reservations", async () => {
  const subscriptionId = "30000000-0000-4000-8000-000000000001";
  for (const [existing, expected] of [
    [null, "invalid"],
    [{ subscriptionId, status: "RELEASED" }, "invalid"],
    [{ subscriptionId, status: "RESERVED" }, "invalid"],
    [
      {
        subscriptionId: "30000000-0000-4000-8000-000000000002",
        status: "REDEEMED",
      },
      "invalid",
    ],
    [{ subscriptionId, status: "REDEEMED" }, "already-redeemed"],
  ] as const) {
    const tx = {
      platformCouponRedemption: {
        updateMany: async () => ({ count: 0 }),
        findUnique: async () => existing,
      },
    } as unknown as Parameters<typeof finalizePlatformCoupon>[0];
    assert.equal(
      await finalizePlatformCoupon(tx, "a".repeat(64), subscriptionId, now),
      expected,
    );
  }
});

test("coupon reservations reject unrelated keys and invalid amounts before SQL", async () => {
  const clinicId = "20000000-0000-4000-8000-000000000001";
  const subscriptionId = "30000000-0000-4000-8000-000000000001";
  const input = {
    code: "LAUNCH-10",
    clinicId,
    ownerUserId: actor,
    subscriptionId,
    redemptionKey: couponRedemptionKey(clinicId, subscriptionId, "LAUNCH-10"),
    planCode: "STARTER_MONTHLY",
    originalMinor: 49900,
  };
  const tx = {} as Parameters<typeof reservePlatformCoupon>[0];
  for (const invalid of [
    { ...input, redemptionKey: "a".repeat(64) },
    { ...input, originalMinor: -1 },
    { ...input, originalMinor: 49900.5 },
    { ...input, originalMinor: 100_000_001 },
  ]) {
    assert.equal(await reservePlatformCoupon(tx, invalid, now), "invalid");
  }
  assert.equal(
    await reservePlatformCoupon(tx, input, new Date("invalid")),
    "invalid",
  );
});

test("retiring an active coupon appends both revisions under the code lock", async () => {
  const active = {
    ...stored,
    state: "ACTIVE",
    providerOfferId: "offer_test123",
    discountDurationCycles: 1,
  };
  const h = harness(stored);
  const writes: unknown[] = [];
  const tx = {
    ...h.tx,
    platformCoupon: {
      findFirst: async () => active,
      create: async (input: unknown) => {
        writes.push(input);
        return { id: "retired-coupon" };
      },
    },
    platformCouponRedemption: { count: async () => 0 },
  } as unknown as Parameters<typeof retireCouponDraft>[0];
  const input = { code: stored.code, expectedVersion: 1, confirmed: true };
  assert.equal(await retireCouponDraft(tx, actor, input), "retired");
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0], {
    data: { ...active, actorUserId: actor, version: 2, state: "RETIRED" },
  });
  assert.equal(h.writes.length, 1);
  assert.match(h.queries[1], /pg_advisory_xact_lock/);
});

test("active coupon retirement refuses outstanding reservations", async () => {
  const h = harness(stored);
  const tx = {
    ...h.tx,
    platformCoupon: {
      findFirst: async () => ({ state: "ACTIVE" }),
      create: async () => {
        throw new Error("Unexpected write");
      },
    },
    platformCouponRedemption: { count: async () => 1 },
  } as unknown as Parameters<typeof retireCouponDraft>[0];
  assert.equal(
    await retireCouponDraft(tx, actor, {
      code: stored.code,
      expectedVersion: 1,
      confirmed: true,
    }),
    "pending-redemptions",
  );
  assert.equal(h.writes.length, 0);
});

test("a retired active revision cannot be reactivated or reserved", async () => {
  const h = harness(stored);
  const tx = {
    ...h.tx,
    platformCoupon: {
      findFirst: async () => ({ state: "RETIRED" }),
      create: async () => {
        throw new Error("Unexpected write");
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
    "stale",
  );
  const clinicId = "20000000-0000-4000-8000-000000000001";
  const subscriptionId = "30000000-0000-4000-8000-000000000001";
  assert.equal(
    await reservePlatformCoupon(
      tx,
      {
        code: stored.code,
        clinicId,
        ownerUserId: actor,
        subscriptionId,
        redemptionKey: couponRedemptionKey(
          clinicId,
          subscriptionId,
          stored.code,
        ),
        planCode: "STARTER_MONTHLY",
        originalMinor: 49900,
      },
      now,
    ),
    "ineligible",
  );
  assert.equal(h.writes.length, 0);
});

test("coupon reservations require the matching tenant and plan and preserve replay terms", async () => {
  const clinicId = "20000000-0000-4000-8000-000000000001";
  const subscriptionId = "30000000-0000-4000-8000-000000000001";
  const input = {
    code: stored.code,
    clinicId,
    ownerUserId: actor,
    subscriptionId,
    redemptionKey: couponRedemptionKey(clinicId, subscriptionId, stored.code),
    planCode: "STARTER_MONTHLY",
    originalMinor: 49900,
  };
  let subscriptionMatches = false;
  let existing: Record<string, unknown> | null = null;
  let writes = 0;
  const tx = {
    $queryRaw: async () => [],
    platformCoupon: {
      findFirst: async () => ({
        ...stored,
        state: "ACTIVE",
        firstSubscriptionOnly: false,
        providerOfferId: "offer_test123",
      }),
    },
    clinicSubscription: {
      findFirst: async ({ where }: { where: unknown }) => {
        assert.deepEqual(where, {
          id: subscriptionId,
          clinicId,
          status: "CHECKOUT_PENDING",
          planVersion: {
            code: input.planCode,
            amountMinor: input.originalMinor,
          },
        });
        return subscriptionMatches ? { id: subscriptionId } : null;
      },
    },
    platformCouponRedemption: {
      findUnique: async () => existing,
      count: async () => 0,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        writes += 1;
        existing = { ...data, id: "redemption" };
        return existing;
      },
    },
    platformCouponRedemptionTransition: { create: async () => ({}) },
  } as unknown as Parameters<typeof reservePlatformCoupon>[0];

  assert.equal(await reservePlatformCoupon(tx, input, now), "invalid");
  assert.equal(writes, 0);
  subscriptionMatches = true;
  assert.equal(await reservePlatformCoupon(tx, input, now), "reserved");
  assert.equal(await reservePlatformCoupon(tx, input, now), "reserved");
  assert.ok(existing);
  const original = { ...(existing as Record<string, unknown>) };
  for (const changed of [
    { clinicId: "other-clinic" },
    { ownerUserId: "other-owner" },
    { termHash: "b".repeat(64) },
    { status: "RELEASED" },
  ]) {
    existing = { ...original, ...changed };
    assert.equal(await reservePlatformCoupon(tx, input, now), "invalid");
  }
  assert.equal(writes, 1);
});
