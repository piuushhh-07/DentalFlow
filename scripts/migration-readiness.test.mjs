import assert from "node:assert/strict";
import { test } from "node:test";

import { assessMigrationLedger } from "./migration-readiness.mjs";

const expected = ["001_initial", "002_security"];
const checksum = "a".repeat(64);
const checksums = new Map(expected.map((name) => [name, checksum]));
const row = (migration_name, changes = {}) => ({
  migration_name,
  checksum,
  finished_at: "2026-12-05T00:00:00Z",
  rolled_back_at: null,
  ...changes,
});

test("reports current only when all expected migrations are completed", () => {
  const report = assessMigrationLedger(
    checksums,
    expected.map((name) => row(name)),
  );
  assert.deepEqual(report, {
    status: "current",
    pending: [],
    unfinished: 0,
    unexpected: 0,
    duplicates: 0,
    checksumMismatches: 0,
  });
  assert.equal(assessMigrationLedger(checksums, []).status, "pending");
  const partial = assessMigrationLedger(checksums, [row(expected[0])]);
  assert.deepEqual(partial.pending, [expected[1]]);
});

test("blocks unfinished, unexpected and duplicate completed records", () => {
  const report = assessMigrationLedger(checksums, [
    row(expected[0]),
    row(expected[0]),
    row(expected[1], { finished_at: null }),
    row("unexpected"),
  ]);
  assert.equal(report.status, "blocked");
  assert.equal(report.unfinished, 1);
  assert.equal(report.unexpected, 1);
  assert.equal(report.duplicates, 1);
  assert.deepEqual(report.pending, [expected[1]]);
});

test("ignores rolled-back attempts and rejects invalid input", () => {
  const report = assessMigrationLedger(checksums, [
    row(expected[0], { finished_at: null, rolled_back_at: "2026-12-05" }),
    ...expected.map((name) => row(name)),
  ]);
  assert.equal(report.status, "current");
  assert.throws(() => assessMigrationLedger(checksums, null));
  assert.throws(() => assessMigrationLedger(checksums, [{}]));
  assert.throws(() => assessMigrationLedger(new Map(), []));
});

test("blocks missing or changed checksums in completed migrations", () => {
  for (const checksum of [undefined, "b".repeat(64)]) {
    const report = assessMigrationLedger(checksums, [
      row(expected[0], { checksum }),
      row(expected[1]),
    ]);
    assert.equal(report.status, "blocked");
    assert.equal(report.checksumMismatches, 1);
    assert.deepEqual(report.pending, []);
  }
});
