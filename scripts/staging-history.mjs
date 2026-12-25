import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { assessMigrationLedger } from "./migration-readiness.mjs";

const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
const production = JSON.parse(read("production-history.json"));
const staging = JSON.parse(read("staging-history.json"));
const sha = (value) => createHash("sha256").update(value).digest("hex");
const manifest = (pairs) =>
  sha(
    pairs
      .map(([name, digest]) => name + ":" + digest)
      .sort()
      .join(","),
  );

// Called inside the same repeatable-read transaction as the ledger.
export async function readHistoryEvidence(client, productionPreflight) {
  const catalogue = await client.query(read("migration-catalogue.sql"));
  const security = await client.query(
    read(
      productionPreflight
        ? "production-preflight-security.sql"
        : "staging-history-security.sql",
    ),
  );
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
  return assessHistory(expected, state, phase, staging, 70, 29, 2);
}

export function assessProductionHistory(expected, state, phase) {
  return assessHistory(expected, state, phase, production, 53, 51, 1);
}

function assessHistory(
  expected,
  state,
  phase,
  pins,
  baseline,
  mismatches,
  rollbacks,
) {
  const blocked = { status: "blocked" };
  const pin = pins[phase];
  const proof = state.evidence;
  if (
    !["preflight", "postflight"].includes(phase) ||
    !pin ||
    expected.size !== 80 ||
    manifest([...expected]) !== pins.repository ||
    proof?.catalogue !== pin.catalogue ||
    proof?.security !== pin.security ||
    proof?.grants !==
      (pins === production && phase === "preflight"
        ? "anon|3|3|0,authenticated|3|3|0,service_role|3|3|0"
        : "anon|3|0|0,authenticated|3|0|0,service_role|3|0|0")
  )
    return blocked;
  const rows = state.rows;
  const report = assessMigrationLedger(expected, rows);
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
  const count = phase === "preflight" ? baseline : 80;
  if (
    rolled.length !== rollbacks ||
    manifest(rolled) !== pins.rollback ||
    applied.length !== count ||
    manifest(applied) !== pin.ledger ||
    report.checksumMismatches !== mismatches ||
    report.pending.length !== 80 - count ||
    report.unexpected ||
    report.duplicates ||
    report.unfinished ||
    report.appliedAfterGap.length
  )
    return blocked;
  return {
    status: count === baseline ? "pending" : "current",
    pending: report.pending,
  };
}
