import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import {
  assessMigrationLedger,
  classifyMigrationChecksums,
} from "./migration-readiness.mjs";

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
    reversed: false,
    appliedAfterGap: [],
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

test("diagnostics distinguish exact, line endings, reviewed history and unknown changes without clearing the strict gate", () => {
  const historical = "20261118170000_patient_lead_conversion";
  const sql = Buffer.from("SELECT 1;\nSELECT 2;\n");
  const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
  const source = new Map([
    ["exact", sql],
    ["line_endings", sql],
    [
      historical,
      readFileSync(
        new URL(
          `../prisma/migrations/${historical}/migration.sql`,
          import.meta.url,
        ),
      ),
    ],
    ["unknown", sql],
  ]);
  const ledger = [
    row("exact", { checksum: hash(sql) }),
    row("line_endings", {
      checksum: hash(Buffer.from("SELECT 1;\r\nSELECT 2;\r\n")),
    }),
    row(historical, {
      checksum:
        "1c9295d0573b734e13f94ac1e1861652847f109bd25e4fed20dca78e66caab5c",
    }),
    row("unknown", { checksum: hash(Buffer.from("SELECT 3;")) }),
    row("unknown", { rolled_back_at: "2026-12-05" }),
    row("unknown", { finished_at: null }),
  ];
  assert.deepEqual(classifyMigrationChecksums(source, ledger), {
    exact: 1,
    lineEndingOnly: ["line_endings"],
    knownHistorical: [historical],
    unexplained: ["unknown"],
  });
  const strict = assessMigrationLedger(
    new Map([...source].map(([name, bytes]) => [name, hash(bytes)])),
    ledger,
  );
  assert.equal(strict.status, "blocked");
  assert.equal(strict.checksumMismatches, 3);
});

test("both line endings of the reviewed 68cc3e9 SQL are historical and still block deployment", () => {
  const name = "20261118170000_patient_lead_conversion";
  const fixture = readFileSync(
    new URL(`./fixtures/${name}/migration.sql`, import.meta.url),
    "utf8",
  );
  assert.equal(
    fixture,
    `ALTER TYPE "PatientLeadStatus" ADD VALUE 'CONVERTED';\n`,
  );
  const reviewed = fixture.slice(0, -1);
  const current = readFileSync(
    new URL(`../prisma/migrations/${name}/migration.sql`, import.meta.url),
  );
  const source = new Map([[name, current]]);
  const expected = new Map([
    [name, createHash("sha256").update(current).digest("hex")],
  ]);
  for (const ending of ["\n", "\r\n"]) {
    const checksum = createHash("sha256")
      .update(reviewed + ending)
      .digest("hex");
    const ledger = [row(name, { checksum })];
    assert.deepEqual(classifyMigrationChecksums(source, ledger), {
      exact: 0,
      lineEndingOnly: [],
      knownHistorical: [name],
      unexplained: [],
    });
    const report = assessMigrationLedger(expected, ledger);
    assert.equal(report.checksumMismatches, 1);
    assert.equal(report.status, "blocked");
  }
});

test("the historical match is specific to the reviewed replacement SQL", () => {
  const name = "20261118170000_patient_lead_conversion";
  const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
  const previous = readFileSync(
    new URL(`./fixtures/${name}/migration.sql`, import.meta.url),
  );
  const current = readFileSync(
    new URL(`../prisma/migrations/${name}/migration.sql`, import.meta.url),
    "utf8",
  );
  const normalizedCurrent = current.replaceAll("\r\n", "\n");
  const ledger = [row(name, { checksum: hash(previous) })];
  const describe = (sql) =>
    classifyMigrationChecksums(new Map([[name, Buffer.from(sql)]]), ledger);
  assert.deepEqual(
    describe(normalizedCurrent.replaceAll("\n", "\r\n")).knownHistorical,
    [name],
  );
  for (const sql of [
    "SELECT 1;\n",
    normalizedCurrent + "SELECT 2;\n",
    normalizedCurrent.trimEnd(),
    normalizedCurrent.replace("CONVERTED", "CHANGED"),
  ]) {
    assert.deepEqual(describe(sql).unexplained, [name]);
  }
});

test("mixed endings and corrupted bytes cannot pass as line ending changes", () => {
  const cases = [
    [Buffer.from("SELECT 1;\nSELECT 2;\r\n"), "SELECT 1;\nSELECT 2;\n"],
    [Buffer.from([0xff, 0x0a]), "\ufffd\r\n"],
    [Buffer.from("SELECT 1;\r\r\n"), "SELECT 1;\r\n"],
  ];
  for (const [bytes, other] of cases) {
    const ledger = [
      row("sql", {
        checksum: createHash("sha256").update(other).digest("hex"),
      }),
    ];
    const result = classifyMigrationChecksums(
      new Map([["sql", bytes]]),
      ledger,
    );
    assert.deepEqual(result.unexplained, ["sql"]);
    assert.deepEqual(result.lineEndingOnly, []);
  }
});

test("missing, misplaced and altered checksums are never reviewed history", () => {
  const name = "20261118170000_patient_lead_conversion";
  const sql = Buffer.from("SELECT 1;\n");
  const source = new Map([
    [name, sql],
    ["misplaced", sql],
    ["missing", sql],
  ]);
  const ledger = [
    row("missing", { checksum: undefined }),
    row("misplaced", {
      checksum:
        "4ccad17e598d5c3475168207b0326002aed87ac1500e8bc46e2f9a96a13b69ca",
    }),
    row(name, { checksum: "b".repeat(64) }),
  ];
  const result = classifyMigrationChecksums(source, ledger);
  assert.deepEqual(result.knownHistorical, []);
  assert.deepEqual(result.unexplained, [name, "misplaced", "missing"]);
});

test("blocks an applied migration after an unapplied predecessor", () => {
  const inventory = new Map([
    ["003_latest", checksum],
    ["001_initial", checksum],
    ["002_security", checksum],
  ]);
  const gap = assessMigrationLedger(inventory, [
    row("003_latest"),
    row("001_initial"),
    row("002_security", { rolled_back_at: "2026-12-05" }),
  ]);
  assert.equal(gap.status, "blocked");
  assert.deepEqual(gap.pending, ["002_security"]);
  assert.deepEqual(gap.appliedAfterGap, ["003_latest"]);
  const prefix = assessMigrationLedger(inventory, [
    row("002_security"),
    row("001_initial"),
  ]);
  assert.equal(prefix.status, "pending");
  assert.deepEqual(prefix.appliedAfterGap, []);
  assert.deepEqual(prefix.pending, ["003_latest"]);
});

test("malformed ledger timestamps cannot qualify as completed or rolled back", () => {
  for (const field of ["finished_at", "rolled_back_at"]) {
    assert.throws(
      () =>
        assessMigrationLedger(checksums, [
          row(expected[0], { [field]: "invalid" }),
        ]),
      /Invalid migration ledger record/,
    );
  }
});

test("completion reversals block even with shuffled rows and matching checksums", () => {
  const rows = [
    row(expected[1]),
    row(expected[0], { finished_at: "2026-12-06" }),
  ];
  assert.equal(assessMigrationLedger(checksums, rows).status, "blocked");
  rows[1].finished_at = "2026-12-04";
  assert.equal(assessMigrationLedger(checksums, rows).status, "current");
});

test("microsecond reversals survive timestamp parsing", () => {
  const rows = expected.map((name, i) =>
    row(name, {
      finished_at: "2026-12-11 05:28:41." + (i ? "459127" : "459658") + "+00",
    }),
  );
  assert.equal(assessMigrationLedger(checksums, rows).status, "blocked");
});
