import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

// Diagnostic only: a historical match never authorizes deployment.
const historicalChecksums = new Map([
  [
    "20261118170000_patient_lead_conversion",
    // Only the LF and CRLF encodings of migration.sql at 68cc3e9.
    new Set([
      "4ccad17e598d5c3475168207b0326002aed87ac1500e8bc46e2f9a96a13b69ca",
      "1c9295d0573b734e13f94ac1e1861652847f109bd25e4fed20dca78e66caab5c",
    ]),
  ],
]);

export function classifyMigrationChecksums(expectedSql, rows) {
  if (!(expectedSql instanceof Map) || !expectedSql.size) {
    throw new Error("Invalid SQL inventory.");
  }
  const checksums = new Map();
  for (const [name, bytes] of expectedSql) {
    const exact = sha256(bytes);
    const lf = Buffer.from(bytes.toString("utf8").replace(/\r\n/g, "\n"));
    const crlf = Buffer.from(lf.toString("utf8").replace(/\n/g, "\r\n"));
    checksums.set(name, {
      exact,
      alternatives: new Set([sha256(lf), sha256(crlf)]),
    });
  }
  const result = {
    exact: 0,
    lineEndingOnly: [],
    knownHistorical: [],
    unexplained: [],
  };
  for (const row of rows) {
    if (row.rolled_back_at !== null || row.finished_at === null) continue;
    const entry = checksums.get(row.migration_name);
    if (!entry) continue;
    if (entry.exact === row.checksum) {
      result.exact += 1;
    } else if (entry.alternatives.has(row.checksum)) {
      result.lineEndingOnly.push(row.migration_name);
    } else if (historicalChecksums.get(row.migration_name)?.has(row.checksum)) {
      result.knownHistorical.push(row.migration_name);
    } else {
      result.unexplained.push(row.migration_name);
    }
  }
  for (const names of [
    result.lineEndingOnly,
    result.knownHistorical,
    result.unexplained,
  ]) {
    names.sort();
  }
  return result;
}

function validTimestamp(value) {
  return value === null || typeof value === "string";
}

export function assessMigrationLedger(expectedChecksums, rows) {
  const expectedNames = [...expectedChecksums.keys()].sort();
  if (!Array.isArray(rows) || expectedNames.length === 0) {
    throw new Error("Invalid migration inventory.");
  }
  const expected = new Set(expectedNames);
  const applied = new Set();
  let unfinished = 0;
  let unexpected = 0;
  let duplicates = 0;
  let checksumMismatches = 0;

  for (const row of rows) {
    if (
      !row ||
      typeof row.migration_name !== "string" ||
      !validTimestamp(row.finished_at) ||
      !validTimestamp(row.rolled_back_at)
    ) {
      throw new Error("Invalid migration ledger record.");
    }
    if (row.rolled_back_at !== null) continue;
    if (!expected.has(row.migration_name)) unexpected += 1;
    if (row.finished_at === null) {
      unfinished += 1;
      continue;
    }
    if (applied.has(row.migration_name)) duplicates += 1;
    applied.add(row.migration_name);
    if (expected.has(row.migration_name)) {
      const checksum = expectedChecksums.get(row.migration_name);
      if (row.checksum !== checksum) checksumMismatches += 1;
    }
  }

  const pending = expectedNames.filter((name) => !applied.has(name)).sort();
  // An applied successor with an unapplied predecessor is not an ordinary
  // pending batch. Review its schema and history before any deployment.
  const firstPending = expectedNames.findIndex((name) => !applied.has(name));
  const appliedAfterGap =
    firstPending === -1
      ? []
      : expectedNames
          .slice(firstPending + 1)
          .filter((name) => applied.has(name));
  const blocked =
    appliedAfterGap.length > 0 ||
    unfinished > 0 ||
    unexpected > 0 ||
    duplicates > 0 ||
    checksumMismatches > 0;
  return {
    status: blocked ? "blocked" : pending.length ? "pending" : "current",
    pending,
    appliedAfterGap,
    unfinished,
    unexpected,
    duplicates,
    checksumMismatches,
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const expected = readdirSync(
      new URL("../prisma/migrations/", import.meta.url),
      { withFileTypes: true },
    )
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    const checksums = new Map();
    const expectedSql = new Map();
    for (const name of expected) {
      const file = new URL(
        `../prisma/migrations/${name}/migration.sql`,
        import.meta.url,
      );
      const bytes = readFileSync(file);
      expectedSql.set(name, bytes);
      checksums.set(name, sha256(bytes));
    }
    const rows = JSON.parse(readFileSync(0, "utf8"));
    const report = assessMigrationLedger(checksums, rows);
    if (process.argv.includes("--explain-checksums")) {
      console.log(
        JSON.stringify(
          {
            ...report,
            checksumDetails: classifyMigrationChecksums(expectedSql, rows),
          },
          null,
          2,
        ),
      );
    } else {
      console.log(JSON.stringify(report, null, 2));
    }
    if (report.status !== "current") process.exitCode = 1;
  } catch {
    console.error("Migration readiness check could not validate the input.");
    process.exitCode = 1;
  }
}
