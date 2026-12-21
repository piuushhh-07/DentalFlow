import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Client } from "pg";

import { createPostgresConnectionOptions } from "../src/lib/db/prisma-client.ts";
import {
  assessStagingHistory,
  readStagingEvidence,
} from "./staging-history.mjs";
import {
  assessMigrationLedger,
  canonicalMigrationSqlBytes,
} from "./migration-readiness.mjs";

const mainProjectId = "prj_C2kvDBOvsOCRv5sNirIuqZmMxMj7";
const stagingReceiverId = "prj_GDAQjCIJOoEOMUPpshCF2l2qhB31";
const productionRef = "paelfcdieccydwvtcyeq";
const stagingRef = "zlloccntplmjtmqpntiy";
const runtimeParameters = new Set([
  "sslmode",
  "schema",
  "connect_timeout",
  "pgbouncer",
  "connection_limit",
  "pool_timeout",
]);

// The dedicated Test Mode receiver is a separate Vercel project. Its
// VERCEL_ENV can be production, but its database must always be staging.
function verifyHostedRuntimeTarget(environment) {
  const main = environment.VERCEL_PROJECT_ID === mainProjectId;
  const receiver = environment.VERCEL_PROJECT_ID === stagingReceiverId;
  if (!main && !receiver) throw new Error();
  const ref =
    main && environment.VERCEL_ENV === "production"
      ? productionRef
      : stagingRef;
  const url = new URL(environment.DATABASE_URL);
  const direct = url.hostname === `db.${ref}.supabase.co`;
  const pooler = /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname);
  const username = decodeURIComponent(url.username);
  const role = pooler ? username.split(".")[0] : username;
  const keys = [...url.searchParams.keys()];
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.password ||
    !/^[a-z_][a-z0-9_]{0,62}$/.test(role) ||
    !(direct || (pooler && username === `${role}.${ref}`)) ||
    !(url.port === "5432" || (pooler && url.port === "6543")) ||
    url.pathname !== "/postgres" ||
    url.hash ||
    new Set(keys).size !== keys.length ||
    keys.some((key) => !runtimeParameters.has(key)) ||
    (url.searchParams.has("schema") &&
      url.searchParams.get("schema") !== "public") ||
    (url.searchParams.has("sslmode") &&
      !["require", "verify-ca", "verify-full"].includes(
        url.searchParams.get("sslmode"),
      ))
  ) {
    throw new Error();
  }

  // The receiver needs no browser Auth client. The app always does.
  if (main || environment.NEXT_PUBLIC_SUPABASE_URL !== undefined) {
    const auth = new URL(environment.NEXT_PUBLIC_SUPABASE_URL);
    if (
      auth.origin !== `https://${ref}.supabase.co` ||
      auth.username ||
      auth.password ||
      auth.pathname !== "/" ||
      auth.search ||
      auth.hash
    ) {
      throw new Error();
    }
  }
  return ref;
}

export function expectedMigrationChecksums() {
  const root = new URL("../prisma/migrations/", import.meta.url);
  const names = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  return new Map(
    names.map((name) => [
      name,
      createHash("sha256")
        .update(
          canonicalMigrationSqlBytes(
            readFileSync(new URL(`${name}/migration.sql`, root)),
          ),
        )
        .digest("hex"),
    ]),
  );
}

async function readHostedSchemaState(
  environment,
  { ledgerOnly = false, staging = false, snapshotStorage = false } = {},
) {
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
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const ledger = await client.query(`
      SELECT migration_name, checksum, finished_at::text, rolled_back_at::text
      FROM public._prisma_migrations
    `);
    const evidence = staging ? await readStagingEvidence(client) : undefined;
    let snapshotStorageReady;
    if (snapshotStorage) {
      // The approved snapshot contains Storage metadata only.
      const storage = await client.query(`
        SELECT NOT EXISTS (SELECT FROM storage.objects)
          AND (SELECT count(*) FROM storage.buckets) = 1
          AND EXISTS (SELECT FROM storage.buckets
            WHERE id = 'dentalflow-insurance-private' AND public IS FALSE) AS ready
      `);
      snapshotStorageReady = storage.rows[0]?.ready === true;
    }
    if (ledgerOnly) {
      await client.query("ROLLBACK");
      return { evidence, rows: ledger.rows, snapshotStorageReady };
    }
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
    await client.query("ROLLBACK");
    return {
      evidence,
      rows: ledger.rows,
      available: schema.rows[0]?.available,
      snapshotStorageReady,
    };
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
    if (
      environment.VERCEL === "1" &&
      environment.VERCEL_ENV !== "development"
    ) {
      throw new Error(
        "Hosted schema gate could not verify deployment context.",
      );
    }
    return "skipped";
  }

  let state;
  let report;
  try {
    const staging = verifyHostedRuntimeTarget(environment) === stagingRef;
    state = await readState(environment, { staging });
    const expected = readExpected();
    report = staging
      ? assessStagingHistory(expected, state, "postflight")
      : assessMigrationLedger(expected, state.rows);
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
      !url.password ||
      // The verification client strips SSL parameters and validates TLS, but
      // Prisma Migrate uses the original URL after preflight. Reject explicit
      // downgrade/insecure modes before approving any migration inventory.
      (url.searchParams.has("sslmode") &&
        !["require", "verify-ca", "verify-full"].includes(
          url.searchParams.get("sslmode"),
        )) ||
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

    const staging = target === "staging";
    state = await readState(environment, {
      ledgerOnly: phase === "preflight",
      staging,
      snapshotStorage: staging,
    });
    const expected = readExpected();
    report = staging
      ? assessStagingHistory(expected, state, phase)
      : assessMigrationLedger(expected, state.rows);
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
    (target === "staging" && state.snapshotStorageReady !== true) ||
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
