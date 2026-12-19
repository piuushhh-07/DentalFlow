import assert from "node:assert/strict";
import test from "node:test";

import {
  summarizeClinicRegistrations,
  summarizePlatformOverview,
} from "./overview-repository";

test("overview counts each aggregate bucket and fills absent statuses", () => {
  const result = summarizePlatformOverview([
    { status: "ACTIVE", count: BigInt(3) },
    { status: "TRIALING", count: BigInt(2) },
    { status: "NO_SUBSCRIPTION", count: BigInt(1) },
  ]);
  assert.equal(result.total, 6);
  assert.equal(result.counts.ACTIVE, 3);
  assert.equal(result.counts.TRIALING, 2);
  assert.equal(result.counts.NO_SUBSCRIPTION, 1);
  assert.equal(result.counts.FAILED, 0);
  assert.equal(summarizePlatformOverview([]).total, 0);
});

test("overview rejects unknown, duplicate and invalid aggregate counts", () => {
  for (const rows of [
    [{ status: "UNKNOWN", count: BigInt(1) }],
    [{ status: "ACTIVE", count: BigInt(-1) }],
    [
      { status: "ACTIVE", count: BigInt(1) },
      { status: "ACTIVE", count: BigInt(1) },
    ],
    [{ status: "ACTIVE", count: BigInt(Number.MAX_SAFE_INTEGER) + BigInt(1) }],
  ]) {
    assert.throws(() => summarizePlatformOverview(rows));
  }
});

test("registration change includes all statuses and handles an empty prior period", () => {
  const row = {
    status: "ACTIVE",
    count: BigInt(5),
    prior: BigInt(3),
    current: BigInt(1),
  };
  assert.deepEqual(
    summarizeClinicRegistrations([
      row,
      { ...row, status: "NO_SUBSCRIPTION", prior: BigInt(0) },
    ]),
    {
      prior: BigInt(3),
      current: BigInt(2),
      change: BigInt(-1),
    },
  );
  assert.equal(
    summarizeClinicRegistrations([{ ...row, prior: BigInt(0) }]).change,
    BigInt(1),
  );
  assert.equal(summarizeClinicRegistrations([]).change, BigInt(0));
  assert.throws(() =>
    summarizeClinicRegistrations([{ ...row, prior: BigInt(-1) }]),
  );
  assert.throws(() =>
    summarizeClinicRegistrations([{ ...row, current: BigInt(3) }]),
  );
});
