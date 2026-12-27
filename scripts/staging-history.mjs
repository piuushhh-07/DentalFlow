import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  assessMigrationLedger,
  completionMicros,
} from "./migration-readiness.mjs";

const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
const pins = JSON.parse(read("staging-history.json"));
const sha = (value) => createHash("sha256").update(value).digest("hex");
const manifest = (pairs) =>
  sha(
    pairs
      .map(([name, digest]) => name + ":" + digest)
      .sort()
      .join(","),
  );

// Called inside the same repeatable-read transaction as the ledger.
export async function readStagingEvidence(client) {
  const catalogue = await client.query(read("migration-catalogue.sql"));
  const security = await client.query(read("staging-history-security.sql"));
  const grants = await client.query(read("migration-api-grants.sql"));
  return {
    catalogue: sha(
      catalogue.rows
        .map((r) => [r.category, r.objects, r.digest].join("|"))
        .join("\n"),
    ),
    security: security.rows[0]?.digest,
    grants: grants.rows
      .map((r) =>
        [
          r.role_name,
          r.billing_tables,
          r.billing_with_privileges,
          r.other_with_privileges,
        ].join("|"),
      )
      .join(","),
  };
}

// This approval covers exactly the two reviewed boundaries. Never derive
// expected digests from a new deployment, normalize bytes or update rows.
export function assessStagingHistory(expected, state, phase) {
  const blocked = { status: "blocked" };
  const pin = pins[phase];
  const proof = state.evidence;
  if (
    !pin ||
    expected.size !== 80 ||
    manifest([...expected]) !== pins.repository ||
    proof?.catalogue !== pin.catalogue ||
    proof?.security !== pin.security ||
    proof?.grants !== "anon|3|0|0,authenticated|3|0|0,service_role|3|0|0"
  )
    return blocked;
  const rows = state.rows;
  const report = assessMigrationLedger(expected, rows);
  if (report.reversed && !reviewedStagingOrder(rows, pin, phase))
    return blocked;
  const rolled = [],
    applied = [];
  for (const row of rows) {
    if (
      !/^[0-9]{14}_[A-Za-z0-9_]+$/.test(row.migration_name) ||
      typeof row.checksum !== "string" ||
      !/^[0-9a-f]{64}$/.test(row.checksum) ||
      (row.rolled_back_at === null) === (row.finished_at === null)
    )
      return blocked;
    (row.rolled_back_at === null ? applied : rolled).push([
      row.migration_name,
      row.checksum,
    ]);
  }
  const count = phase === "preflight" ? 70 : 80;
  if (
    rolled.length !== 2 ||
    manifest(rolled) !== pins.rollback ||
    applied.length !== count ||
    manifest(applied) !== pin.ledger ||
    report.checksumMismatches !== 29 ||
    report.pending.length !== 80 - count ||
    report.unexpected ||
    report.duplicates ||
    report.unfinished ||
    report.appliedAfterGap.length
  )
    return blocked;
  return {
    status: count === 70 ? "pending" : "current",
    pending: report.pending,
  };
}

// Only the pinned staging ledger may have 52,53,51. All original ledger,
// rollback, schema, grants and security checks still apply to the unmodified rows.
function reviewedStagingOrder(rows, pin, phase) {
  if (pin.ledger !== JSON.parse(read("staging-history.json"))[phase]?.ledger)
    return false;
  const byName = new Map(
    rows
      .filter((r) => r.rolled_back_at === null)
      .map((r) => [r.migration_name, completionMicros(r.finished_at)]),
  );
  const times = [...byName.keys()].sort().map((n) => byName.get(n));
  const [insurance, operations, grants] = times.slice(50, 53);
  if (
    insurance !== completionMicros("2026-11-21T05:18:50.925285Z") ||
    operations !== completionMicros("2026-11-20T19:02:51.955325Z") ||
    grants !== completionMicros("2026-11-20T19:11:55.601108Z")
  )
    return false;
  times.splice(50, 3, operations, grants, insurance);
  return times.every((t, i) => i === 0 || t > times[i - 1]);
}
