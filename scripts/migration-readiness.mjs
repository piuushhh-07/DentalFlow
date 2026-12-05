import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

function validTimestamp(value) {
  return value === null || typeof value === "string";
}

export function assessMigrationLedger(expectedNames, rows) {
  if (!Array.isArray(rows) || expectedNames.length === 0) {
    throw new Error("Invalid migration inventory.");
  }
  const expected = new Set(expectedNames);
  const applied = new Set();
  let unfinished = 0;
  let unexpected = 0;
  let duplicates = 0;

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
  }

  const pending = expectedNames.filter((name) => !applied.has(name)).sort();
  const blocked = unfinished > 0 || unexpected > 0 || duplicates > 0;
  return {
    status: blocked ? "blocked" : pending.length ? "pending" : "current",
    pending,
    unfinished,
    unexpected,
    duplicates,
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
    const report = assessMigrationLedger(
      expected,
      JSON.parse(readFileSync(0, "utf8")),
    );
    console.log(JSON.stringify(report, null, 2));
    if (report.status !== "current") process.exitCode = 1;
  } catch {
    console.error("Migration readiness check could not validate the input.");
    process.exitCode = 1;
  }
}
