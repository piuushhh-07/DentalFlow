import assert from "node:assert/strict";
import test from "node:test";

import { createCouponDraft, retireCouponDraft } from "./coupon-drafts";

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
