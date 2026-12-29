import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { evaluateHostedRecoveryAcceptance } from "./hosted-recovery-acceptance.mjs";

function fixture() {
  const checks = Object.fromEntries(
    [
      "destinationApproved",
      "independentKeyCustody",
      "isolatedRestore",
      "databaseAndObjectDigestsMatch",
      "tenantDenials",
      "authorizedFileAccess",
      "signIn",
      "billingAccess",
      "databaseHistoryReviewed",
      "objectHistoryReviewed",
      "ownerAcknowledged",
      "alternateAcknowledged",
    ].map((key) => [
      key,
      { verified: true, evidence: "private reference " + key },
    ]),
  );
  const usablePointsAt = Array.from({ length: 721 }, (_, index) =>
    new Date(
      Date.parse("2026-11-18T10:00:00Z") + index * 3_600_000,
    ).toISOString(),
  );
  const source = {
    restorePointAt: "2026-12-18T09:00:00Z",
    oldestUsableAt: "2026-11-18T10:00:00Z",
    newestUsableAt: "2026-12-18T10:00:00Z",
    usablePointsAt,
  };
  return {
    lossAt: "2026-12-18T10:00:00Z",
    outageStartedAt: "2026-12-18T10:00:00Z",
    serviceVerifiedAt: "2026-12-18T18:00:00Z",
    database: { ...source, usablePointsAt: [...usablePointsAt] },
    objects: { ...source, usablePointsAt: [...usablePointsAt] },
    checks,
  };
}
const now = Date.parse("2026-12-18T19:00:00Z");
const evaluate = (record) => evaluateHostedRecoveryAcceptance(record, now);

test("review-ready requires a common point, measured timings and evidence", () => {
  const report = evaluate(fixture());
  assert.deepEqual(report, {
    status: "review-ready",
    findings: [],
    lossMs: 3_600_000,
    outageMs: 28_800_000,
  });
  assert.doesNotMatch(JSON.stringify(report), /private reference/);
});

test("one second over either objective fails closed", () => {
  const record = fixture();
  record.database.restorePointAt = "2026-12-18T08:59:59Z";
  record.objects.restorePointAt = record.database.restorePointAt;
  record.database.usablePointsAt.push(record.database.restorePointAt);
  record.objects.usablePointsAt.push(record.objects.restorePointAt);
  record.serviceVerifiedAt = "2026-12-18T18:00:01Z";
  assert.deepEqual(evaluate(record).findings, [
    "recovery_point",
    "service_recovery",
  ]);
});

test("inconsistent, future and malformed timestamps are not evidence", () => {
  for (const value of [
    "2026-12-18T09:01:00Z",
    "2026-12-19T09:00:00Z",
    "2026-02-30T09:00:00Z",
    "2026-12-18T09:00:00+00:00",
    null,
  ]) {
    const record = fixture();
    record.objects.restorePointAt = value;
    assert.ok(evaluate(record).findings.includes("recovery_point"));
  }
  const record = fixture();
  record.serviceVerifiedAt = "2026-12-18T20:00:00Z";
  assert.ok(evaluate(record).findings.includes("service_recovery"));
});

test("both retained histories need oldest, newest and reviewed coverage", () => {
  const record = fixture();
  record.database.oldestUsableAt = "2026-11-18T10:00:01Z";
  record.objects.newestUsableAt = "2026-12-18T08:59:59Z";
  record.checks.objectHistoryReviewed.verified = false;
  assert.deepEqual(evaluate(record).findings, [
    "database_retention",
    "object_retention",
    "paired_retention_coverage",
    "objectHistoryReviewed",
  ]);
});

test("missing approval or private evidence never produces review-ready", () => {
  const record = fixture();
  record.checks.destinationApproved = { verified: true, evidence: "" };
  delete record.checks.alternateAcknowledged;
  assert.deepEqual(evaluate(record).findings, [
    "destinationApproved",
    "alternateAcknowledged",
  ]);
  assert.equal(evaluate({}).status, "no-go");
});

test("endpoint claims without hourly paired inventory or with a gap fail", () => {
  for (const change of [
    (record) => delete record.database.usablePointsAt,
    (record) => record.objects.usablePointsAt.splice(300, 1),
    (record) => {
      record.database.usablePointsAt.splice(300, 1);
      record.objects.usablePointsAt.splice(300, 1);
    },
    (record) => {
      record.objects.usablePointsAt[300] = "2026-11-30T22:00:01Z";
    },
    (record) => {
      record.database.usablePointsAt.push(record.database.usablePointsAt[0]);
    },
    (record) => {
      record.objects.usablePointsAt.push("2026-12-18T10:00:01Z");
    },
    (record) => {
      record.objects.usablePointsAt[300] = "invalid";
    },
  ]) {
    const record = fixture();
    change(record);
    assert.ok(evaluate(record).findings.includes("paired_retention_coverage"));
  }
});

test("the shared retained points must include the restored point", () => {
  const record = fixture();
  record.database.restorePointAt = "2026-12-18T09:30:00Z";
  record.objects.restorePointAt = record.database.restorePointAt;
  assert.deepEqual(evaluate(record).findings, ["paired_retention_coverage"]);
});

test("a single missing hour at a window edge also fails", () => {
  const record = fixture();
  record.objects.usablePointsAt.shift();
  record.objects.oldestUsableAt = record.objects.usablePointsAt[0];
  assert.deepEqual(evaluate(record).findings, [
    "object_retention",
    "paired_retention_coverage",
  ]);
});

test("the newest common point must be within an hour of loss", () => {
  const record = fixture();
  record.objects.usablePointsAt.splice(-2);
  record.objects.newestUsableAt = record.objects.usablePointsAt.at(-1);
  assert.ok(evaluate(record).findings.includes("paired_retention_coverage"));
});

function runReview(input) {
  const script = fileURLToPath(
    new URL("./hosted-recovery-acceptance.mjs", import.meta.url),
  );
  return spawnSync(process.execPath, [script], { input, encoding: "utf8" });
}

test("CLI accepts a formatted review with 1,000 points per source", () => {
  const record = fixture();
  for (const source of [record.database, record.objects]) {
    for (const point of source.usablePointsAt.slice(0, 279)) {
      source.usablePointsAt.push(
        new Date(Date.parse(point) + 1_800_000).toISOString(),
      );
    }
    source.usablePointsAt.sort();
  }
  const input = JSON.stringify(record, null, 2).replaceAll("2026-", "2020-");
  assert.ok(Buffer.byteLength(input) > 64 * 1024);
  const result = runReview(input);
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).status, "review-ready");
  assert.doesNotMatch(result.stdout + result.stderr, /private reference/);
});

test("CLI rejects malformed UTF-8 and oversized input without leaking evidence", () => {
  const input = Buffer.from(
    JSON.stringify(fixture()).replaceAll("2026-", "2020-"),
  );
  const corrupt = Buffer.from(input);
  corrupt[corrupt.indexOf("private reference")] = 0xff;
  for (const data of [
    corrupt,
    Buffer.concat([input, Buffer.alloc(128 * 1024, 32)]),
  ]) {
    const result = runReview(data);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.equal(
      result.stderr.trim(),
      "Invalid or unavailable hosted recovery record.",
    );
  }
});
