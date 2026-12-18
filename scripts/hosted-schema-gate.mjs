import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Client } from "pg";

import { createPostgresConnectionOptions } from "../src/lib/db/prisma-client.ts";
import { assessMigrationLedger } from "./migration-readiness.mjs";

function expectedMigrationChecksums() {
  const root = new URL("../prisma/migrations/", import.meta.url);
  const names = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  return new Map(
    names.map((name) => [
      name,
      createHash("sha256")
        .update(readFileSync(new URL(`${name}/migration.sql`, root)))
        .digest("hex"),
    ]),
  );
}

async function readHostedSchemaState(environment, { ledgerOnly = false } = {}) {
  if (!environment.DATABASE_URL) throw new Error("Missing runtime database.");
  const url = new URL(environment.DATABASE_URL);
  for (const key of ["pgbouncer", "connection_limit", "pool_timeout"]) {
    url.searchParams.delete(key);
  }
  const client = new Client({
    ...createPostgresConnectionOptions(
      url.toString(),
      environment.SUPABASE_CA_CERT,
    ),
    connectionTimeoutMillis: 5000,
    query_timeout: 10000,
  });
  try {
    await client.connect();
    const ledger = await client.query(`
      SELECT migration_name, checksum, finished_at::text, rolled_back_at::text
      FROM public._prisma_migrations
    `);
    if (ledgerOnly) return { rows: ledger.rows };
    const schema = await client.query(`
      SELECT
        to_regclass('public.clinic_access_transitions') IS NOT NULL
          AND to_regclass('public.platform_feature_flag_transitions') IS NOT NULL
          AND to_regclass('public.platform_campaign_revisions') IS NOT NULL
          AND to_regclass('public.platform_coupon_drafts') IS NOT NULL
            AND to_regclass('public.platform_coupons') IS NOT NULL
            AND to_regclass('public.platform_coupon_redemptions') IS NOT NULL
            AND to_regclass('public.platform_coupon_redemption_transitions') IS NOT NULL
            AND to_regclass('public.support_ticket_replies') IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM pg_catalog.pg_trigger
            WHERE tgrelid = to_regclass('public.clinic_access_transitions')
              AND tgname = 'clinic_access_transition_append_only'
              AND NOT tgisinternal
              AND tgenabled IN ('O', 'A')
          )
          AND EXISTS (
            SELECT 1 FROM pg_catalog.pg_trigger
            WHERE tgrelid = to_regclass('public.platform_coupons')
              AND tgname = 'platform_coupon_append_only'
              AND NOT tgisinternal
              AND tgenabled IN ('O', 'A')
          )
          AND EXISTS (
            SELECT 1 FROM pg_catalog.pg_trigger
            WHERE tgrelid = to_regclass('public.platform_coupon_redemptions')
              AND tgname = 'platform_coupon_redemption_terms_immutable'
              AND NOT tgisinternal
              AND tgenabled IN ('O', 'A')
          )
          AND EXISTS (
            SELECT 1 FROM pg_catalog.pg_trigger
            WHERE tgrelid = to_regclass('public.platform_coupon_redemptions')
              AND tgname = 'platform_coupon_redemption_no_removal'
              AND NOT tgisinternal
              AND tgenabled IN ('O', 'A')
          )
          AND EXISTS (
            SELECT 1 FROM pg_catalog.pg_trigger
            WHERE tgrelid = to_regclass('public.platform_coupon_redemption_transitions')
              AND tgname = 'platform_coupon_redemption_transition_append_only'
              AND NOT tgisinternal
              AND tgenabled IN ('O', 'A')
          )
          AND EXISTS (
            SELECT 1 FROM pg_catalog.pg_trigger
            WHERE tgrelid = to_regclass('public.support_ticket_replies')
              AND tgname = 'support_ticket_reply_append_only'
              AND NOT tgisinternal
              AND tgenabled IN ('O', 'A')
          ) AS available
    `);
    return { rows: ledger.rows, available: schema.rows[0]?.available };
  } finally {
    await client.end().catch(() => {});
  }
}

export async function runHostedSchemaGate({
  environment = process.env,
  readState = readHostedSchemaState,
  readExpected = expectedMigrationChecksums,
} = {}) {
  if (!["production", "preview"].includes(environment.VERCEL_ENV)) {
    return "skipped";
  }

  let state;
  let report;
  try {
    state = await readState(environment);
    report = assessMigrationLedger(readExpected(), state.rows);
  } catch {
    throw new Error("Hosted schema gate could not verify migration readiness.");
  }
  if (report.status !== "current" || state.available !== true) {
    throw new Error("Hosted schema gate blocked an incompatible release.");
  }
  return "ready";
}

async function runMigrationGate({
  target,
  phase,
  environment = process.env,
  readState = readHostedSchemaState,
  readExpected = expectedMigrationChecksums,
} = {}) {
  if (phase !== "preflight" && phase !== "postflight") {
    throw new Error("Invalid migration gate phase.");
  }

  let state;
  let report;
  try {
    const url = new URL(environment.DATABASE_URL);
    const project =
      target === "production" ? "paelfcdieccydwvtcyeq" : "zlloccntplmjtmqpntiy";
    const username = decodeURIComponent(url.username);
    const parameters = Array.from(url.searchParams.keys());
    const targetMatches =
      (url.hostname === `db.${project}.supabase.co` &&
        username === "postgres") ||
      (url.hostname.endsWith(".pooler.supabase.com") &&
        username === `postgres.${project}`);
    if (
      !targetMatches ||
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      url.port !== "5432" ||
      url.pathname !== "/postgres" ||
      url.hash !== "" ||
      new Set(parameters).size !== parameters.length ||
      parameters.some(
        (key) => !["sslmode", "schema", "connect_timeout"].includes(key),
      ) ||
      (url.searchParams.has("schema") &&
        url.searchParams.get("schema") !== "public") ||
      environment.DIRECT_URL !== environment.DATABASE_URL
    ) {
      throw new Error("Invalid production target.");
    }

    state = await readState(environment, { ledgerOnly: phase === "preflight" });
    const expected = readExpected();
    report = assessMigrationLedger(expected, state.rows);
    // This is an upgrade gate for an existing production database, not
    // authorization to initialize a new database from an empty ledger.
    if (
      report.status === "pending" &&
      report.pending.length === expected.size
    ) {
      throw new Error("Missing production migration baseline.");
    }
  } catch {
    throw new Error("Migration gate could not verify readiness.");
  }

  if (
    report.status === "blocked" ||
    (phase === "postflight" &&
      (report.status !== "current" || state.available !== true))
  ) {
    throw new Error("Migration gate blocked an inconsistent schema or ledger.");
  }
  return { status: report.status, pending: report.pending.length };
}

export function runProductionMigrationGate(options = {}) {
  return runMigrationGate({ ...options, target: "production" });
}

export function runStagingMigrationGate(options = {}) {
  return runMigrationGate({ ...options, target: "staging" });
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const mode = process.argv[2];
    if (
      mode === "--production-migration-preflight" ||
      mode === "--production-migration-postflight"
    ) {
      const phase =
        mode === "--production-migration-preflight"
          ? "preflight"
          : "postflight";
      const result = await runProductionMigrationGate({ phase });
      console.log(
        `Production migration ${phase}: ${result.status}; pending: ${result.pending}.`,
      );
    } else if (
      mode === "--staging-migration-preflight" ||
      mode === "--staging-migration-postflight"
    ) {
      const phase =
        mode === "--staging-migration-preflight" ? "preflight" : "postflight";
      const result = await runStagingMigrationGate({ phase });
      console.log(
        `Staging migration gate: ${result.status}; pending: ${result.pending}.`,
      );
    } else if (mode === undefined) {
      const result = await runHostedSchemaGate();
      console.log(`Hosted schema gate: ${result}.`);
    } else {
      throw new Error("Unrecognized schema gate mode.");
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
