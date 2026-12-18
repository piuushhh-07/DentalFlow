import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  runHostedSchemaGate,
  runProductionMigrationGate,
  runStagingMigrationGate,
} from "./hosted-schema-gate.mjs";

const checksum = "a".repeat(64);
const readExpected = () => new Map([["001_initial", checksum]]);
const row = {
  migration_name: "001_initial",
  checksum,
  finished_at: "2026-12-16",
  rolled_back_at: null,
};
const ready = { rows: [row], available: true };
const productionRef = "paelfcdieccydwvtcyeq";
const stagingRef = "zlloccntplmjtmqpntiy";
const mainProjectId = "prj_C2kvDBOvsOCRv5sNirIuqZmMxMj7";
const stagingReceiverId = "prj_GDAQjCIJOoEOMUPpshCF2l2qhB31";

function hostedEnvironment(VERCEL_ENV, receiver = false) {
  const ref =
    VERCEL_ENV === "production" && !receiver ? productionRef : stagingRef;
  return {
    VERCEL: "1",
    VERCEL_ENV,
    VERCEL_PROJECT_ID: receiver ? stagingReceiverId : mainProjectId,
    DATABASE_URL: `postgresql://postgres.${ref}:synthetic@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require`,
    ...(receiver
      ? {}
      : { NEXT_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co` }),
  };
}

test("local and disposable builds do not read a hosted database", async () => {
  assert.equal(
    await runHostedSchemaGate({
      environment: {},
      readState: () => assert.fail("Unexpected hosted connection"),
      readExpected: () => assert.fail("Unexpected inventory read"),
    }),
    "skipped",
  );
});

test("both hosted targets require the complete schema and ledger", async () => {
  for (const VERCEL_ENV of ["production", "preview"]) {
    assert.equal(
      await runHostedSchemaGate({
        environment: hostedEnvironment(VERCEL_ENV),
        readState: async () => ready,
        readExpected,
      }),
      "ready",
    );
    for (const state of [
      { ...ready, available: false },
      { ...ready, available: undefined },
      { ...ready, rows: [] },
      { ...ready, rows: [{ ...row, checksum: "b".repeat(64) }] },
      { ...ready, rows: [{ ...row, finished_at: null }] },
    ]) {
      await assert.rejects(
        runHostedSchemaGate({
          environment: hostedEnvironment(VERCEL_ENV),
          readState: async () => state,
          readExpected,
        }),
        /blocked an incompatible release/,
      );
    }
  }
});

test("connection and inventory failures block without leaking details", async () => {
  await assert.rejects(
    runHostedSchemaGate({
      environment: hostedEnvironment("production"),
      readState: async () => {
        throw new Error("synthetic private connection details");
      },
      readExpected,
    }),
    { message: "Hosted schema gate could not verify migration readiness." },
  );
  await assert.rejects(
    runHostedSchemaGate({
      environment: hostedEnvironment("preview"),
      readState: async () => ready,
      readExpected: () => {
        throw new Error("synthetic private inventory details");
      },
    }),
    { message: "Hosted schema gate could not verify migration readiness." },
  );
});

const fixtureUrl =
  "postgresql://postgres.paelfcdieccydwvtcyeq:synthetic@aws-0-ap-south-1.pooler.supabase.com:5432/postgres";
const productionEnvironment = {
  DATABASE_URL: fixtureUrl,
  DIRECT_URL: fixtureUrl,
};

test("production preflight permits only exact current or contiguous pending history", async () => {
  const run = (rows) =>
    runProductionMigrationGate({
      phase: "preflight",
      environment: productionEnvironment,
      readState: async (_environment, options) => {
        assert.equal(options.ledgerOnly, true);
        return { rows };
      },
      readExpected,
    });

  await assert.rejects(run([]), /could not verify readiness/);
  assert.deepEqual(await run([row]), { status: "current", pending: 0 });
  for (const rows of [
    [{ ...row, checksum: "b".repeat(64) }],
    [{ ...row, finished_at: null }],
    [row, row],
    [{ ...row, migration_name: "unknown" }],
  ]) {
    await assert.rejects(run(rows), /blocked an inconsistent schema or ledger/);
  }
});

test("production postflight requires all migrations and security objects", async () => {
  const run = (state) =>
    runProductionMigrationGate({
      phase: "postflight",
      environment: productionEnvironment,
      readState: async (_environment, options) => {
        assert.equal(options.ledgerOnly, false);
        return state;
      },
      readExpected,
    });

  assert.deepEqual(await run(ready), { status: "current", pending: 0 });
  await assert.rejects(
    run({ rows: [], available: true }),
    /could not verify readiness/,
  );
  for (const state of [
    { ...ready, available: false },
    { ...ready, rows: [{ ...row, checksum: "b".repeat(64) }] },
  ]) {
    await assert.rejects(
      run(state),
      /blocked an inconsistent schema or ledger/,
    );
  }
});

test("production migration gate rejects incorrect targets before reading", async () => {
  for (const environment of [
    {},
    { ...productionEnvironment, DIRECT_URL: "wrong" },
    ...[
      fixtureUrl.replace(":5432/", ":6543/"),
      fixtureUrl.replace("/postgres", "/other"),
      fixtureUrl + "?host=localhost",
      fixtureUrl + "?schema=private",
      fixtureUrl + "?sslmode=require&sslmode=disable",
      fixtureUrl + "#fragment",
      fixtureUrl.replace("paelfcdieccydwvtcyeq", "zlloccntplmjtmqpntiy"),
    ].map((url) => ({ DATABASE_URL: url, DIRECT_URL: url })),
  ]) {
    await assert.rejects(
      runProductionMigrationGate({
        phase: "preflight",
        environment,
        readState: () => assert.fail("Unexpected connection"),
        readExpected,
      }),
      /could not verify readiness/,
    );
  }
});

test("staging preflight rejects production and inconsistent migration history", async () => {
  const url = fixtureUrl.replace(
    "paelfcdieccydwvtcyeq",
    "zlloccntplmjtmqpntiy",
  );
  await assert.rejects(
    runStagingMigrationGate({
      phase: "preflight",
      environment: productionEnvironment,
      readState: () => assert.fail("Unexpected production connection"),
      readExpected,
    }),
    /could not verify readiness/,
  );
  const run = (phase, state) =>
    runStagingMigrationGate({
      phase,
      environment: { DATABASE_URL: url, DIRECT_URL: url },
      readState: async () => state,
      readExpected,
    });
  assert.deepEqual(await run("preflight", ready), {
    status: "current",
    pending: 0,
  });
  await assert.rejects(
    run("preflight", { rows: [{ ...row, checksum: "b".repeat(64) }] }),
    /blocked an inconsistent schema or ledger/,
  );
  await assert.rejects(
    run("postflight", { ...ready, available: false }),
    /blocked an inconsistent schema or ledger/,
  );
});

test("staging deploy requires preflight before migration writes", () => {
  const path = "../.github/workflows/staging-prisma-migrations.yml";
  const workflow = readFileSync(new URL(path, import.meta.url), "utf8");
  assert.doesNotMatch(workflow, /migrate\s+resolve/);
  assert.doesNotMatch(workflow, /repair_interrupted_migrations/);
  assert.doesNotMatch(workflow, /continue-on-error:\s*true/);
  const preflight = workflow.indexOf("--staging-migration-preflight");
  const deploy = workflow.indexOf("npx prisma migrate deploy");
  const postflight = workflow.indexOf("--staging-migration-postflight");
  assert.ok(preflight >= 0 && deploy > preflight && postflight > deploy);
});

test("staging receiver production deployments may connect only to staging", async () => {
  const receiver = hostedEnvironment("production", true);
  assert.equal(
    await runHostedSchemaGate({
      environment: receiver,
      readState: async () => ready,
      readExpected,
    }),
    "ready",
  );
  await assert.rejects(
    runHostedSchemaGate({
      environment: {
        ...receiver,
        DATABASE_URL: receiver.DATABASE_URL.replace(stagingRef, productionRef),
      },
      readState: async () => ready,
      readExpected,
    }),
    /could not verify migration readiness/,
  );
});

test("incorrect hosted project, database, Auth target or parameters fail before connecting", async () => {
  for (const kind of ["preview", "production"]) {
    const environment = hostedEnvironment(kind);
    const from = kind === "preview" ? stagingRef : productionRef;
    const to = kind === "preview" ? productionRef : stagingRef;
    for (const change of [
      { VERCEL_PROJECT_ID: undefined },
      { VERCEL_PROJECT_ID: "unreviewed" },
      { DATABASE_URL: environment.DATABASE_URL.replace(from, to) },
      { NEXT_PUBLIC_SUPABASE_URL: `https://${to}.supabase.co` },
      { NEXT_PUBLIC_SUPABASE_URL: undefined },
      {
        NEXT_PUBLIC_SUPABASE_URL: environment.NEXT_PUBLIC_SUPABASE_URL + "?x=y",
      },
      { DATABASE_URL: environment.DATABASE_URL + "&host=localhost" },
      { DATABASE_URL: environment.DATABASE_URL + "&sslmode=disable" },
      {
        DATABASE_URL: environment.DATABASE_URL.replace("/postgres?", "/other?"),
      },
      { DATABASE_URL: environment.DATABASE_URL.replace(":synthetic@", ":@") },
    ]) {
      await assert.rejects(
        runHostedSchemaGate({
          environment: { ...environment, ...change },
          readState: async () => ready,
          readExpected,
        }),
        /could not verify migration readiness/,
      );
    }
  }
});

test("an exposed Vercel context does not silently skip an unknown target", async () => {
  await assert.rejects(
    runHostedSchemaGate({
      environment: { VERCEL: "1" },
      readState: () => assert.fail("Unexpected connection"),
      readExpected,
    }),
    /could not verify deployment context/,
  );
});

test("a reviewed direct runtime connection with a non-postgres role is valid", async () => {
  const environment = hostedEnvironment("preview");
  environment.DATABASE_URL =
    `postgresql://dentalflow_runtime:synthetic@db.${stagingRef}.supabase.co:5432/postgres?sslmode=verify-full`;
  assert.equal(
    await runHostedSchemaGate({
      environment,
      readState: async () => ready,
      readExpected,
    }),
    "ready",
  );
});
