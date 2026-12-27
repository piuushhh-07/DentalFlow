import { createHash } from "node:crypto";
import { assessStagingHistory } from "./staging-history.mjs";
import { checkStagingRecovery } from "./staging-recovery-check.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  expectedMigrationChecksums,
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
const pins = JSON.parse(
  readFileSync(new URL("staging-history.json", import.meta.url)),
);
const repository = expectedMigrationChecksums();
const windowsIndexes = new Set([
  1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22,
  23, 24, 25, 26, 27, 28, 50,
]);
const completed = [...repository]
  .sort()
  .map(([migration_name, checksum], i) => {
    if (windowsIndexes.has(i)) {
      const sql = readFileSync(
        new URL(
          "../prisma/migrations/" + migration_name + "/migration.sql",
          import.meta.url,
        ),
        "utf8",
      );
      checksum = createHash("sha256")
        .update(sql.replace(/\n/g, "\r\n"))
        .digest("hex");
    }
    if (i === 45)
      checksum = createHash("sha256")
        .update(
          readFileSync(
            new URL(
              "fixtures/" + migration_name + "/migration.sql",
              import.meta.url,
            ),
          ),
        )
        .digest("hex");
    return { ...row, migration_name, checksum };
  });
const rollback = [
  [
    "20261114090000_patient_archive",
    "649873f994393ff97851906fe2267dd63ced3c4c7d552013cf1f7a5ce839764e",
  ],
  [
    "20261118170000_patient_lead_conversion",
    "853aacf3edeebe7d87fc2f65f47c4fb23a354ede261d6875ec966c9e372ccc90",
  ],
].map(([migration_name, checksum]) => ({
  migration_name,
  checksum,
  finished_at: null,
  rolled_back_at: "2026-11-19",
}));
function fixture(phase) {
  return {
    available: true,
    snapshotStorageReady: true,
    rows: [...completed.slice(0, phase === "preflight" ? 70 : 80), ...rollback],
    evidence: {
      catalogue: pins[phase].catalogue,
      security: pins[phase].security,
      grants: "anon|3|0|0,authenticated|3|0|0,service_role|3|0|0",
    },
  };
}
const staged = fixture("postflight");

test("reviewed staging history fails closed on file, rollback, ledger or catalogue drift", () => {
  for (const phase of ["preflight", "postflight"]) {
    const state = fixture(phase);
    assert.equal(
      assessStagingHistory(repository, state, phase).status,
      phase === "preflight" ? "pending" : "current",
    );
    const reject = (change) =>
      assert.equal(
        assessStagingHistory(repository, { ...state, ...change }, phase).status,
        "blocked",
      );
    for (const key of ["grants", "security", "catalogue"])
      reject({ evidence: { ...state.evidence, [key]: "changed" } });
    reject({ evidence: undefined });
    reject({ rows: state.rows.slice(1) });
    reject({ rows: [...state.rows, state.rows[0]] });
    for (const key of [
      "checksum",
      "finished_at",
      "rolled_back_at",
      "migration_name",
    ]) {
      for (const i of [
        0,
        45,
        69,
        state.rows.length - 1,
        state.rows.length - 3,
      ]) {
        const rows = structuredClone(state.rows);
        rows[i][key] =
          key === "finished_at"
            ? null
            : key === "rolled_back_at"
              ? "2026-12-19"
              : "0".repeat(64);
        if (
          rows[i][key] === state.rows[i][key] ||
          (i === rows.length - 1 && key === "rolled_back_at")
        )
          continue;
        reject({ rows });
      }
    }
    const changed = new Map(repository);
    changed.set(completed[79].migration_name, "0".repeat(64));
    assert.equal(assessStagingHistory(changed, state, phase).status, "blocked");
  }
});

test("production never accepts reviewed staging history", async () => {
  await assert.rejects(
    runProductionMigrationGate({
      environment: productionEnvironment,
      phase: "postflight",
      readState: async () => staged,
    }),
    /blocked/,
  );
  await assert.rejects(
    runHostedSchemaGate({
      environment: hostedEnvironment("production"),
      readState: async () => staged,
    }),
    /blocked/,
  );
});

test("staging writes require recent recovery attestation and reviewed revision", () => {
  const start = "2026-12-19T14:00:00Z";
  const env = {
    GITHUB_REF: "refs/heads/master",
    GITHUB_SHA: "a".repeat(40),
    REVIEWED_MIGRATION_COMMIT: "a".repeat(40),
    EXPECTED_PENDING_MIGRATIONS: "10",
    CONFIRM_VERIFIED_RECOVERY: "yes",
    BACKUP_STARTED_UTC: start,
  };
  const at = Date.parse(start);
  checkStagingRecovery(env, at + 3599999);
  for (const time of [at - 1, at + 3600000, NaN])
    assert.throws(() => checkStagingRecovery(env, time));
  for (const key of Object.keys(env))
    assert.throws(() => checkStagingRecovery({ ...env, [key]: "" }, at));
});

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
    const ready =
      VERCEL_ENV === "preview" ? staged : { rows: [row], available: true };
    const readExpected =
      VERCEL_ENV === "preview"
        ? () => repository
        : () => new Map([[row.migration_name, checksum]]);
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

test("migration gates reject explicit TLS downgrades before any read", async () => {
  for (const [run, projectRef] of [
    [runProductionMigrationGate, "paelfcdieccydwvtcyeq"],
    [runStagingMigrationGate, "zlloccntplmjtmqpntiy"],
  ]) {
    const base = new URL(
      fixtureUrl.replace("paelfcdieccydwvtcyeq", projectRef),
    );
    // Preserve order to catch ambiguous direct CLI interpretations, even if
    // URLSearchParams.get() returns a secure first value.
    for (const query of [
      "sslmode=disable",
      "sslmode=allow",
      "sslmode=prefer",
      "sslmode=",
      "sslmode=unknown",
      "sslmode=require&sslmode=disable",
      "sslmode=disable&sslmode=require",
      "sslmode=require&sslmode=require",
      "sslmode=require&sslaccept=accept_invalid_certs",
      "sslaccept=accept_invalid_certs",
    ]) {
      const url = new URL(base);
      url.search = query;
      await assert.rejects(
        run({
          phase: "preflight",
          environment: {
            DATABASE_URL: url.toString(),
            DIRECT_URL: url.toString(),
          },
          readState: () => assert.fail("Unexpected connection"),
        }),
        /could not verify readiness/,
      );
    }
    const missingPassword = new URL(base);
    missingPassword.password = "";
    await assert.rejects(
      run({
        phase: "preflight",
        environment: {
          DATABASE_URL: missingPassword.toString(),
          DIRECT_URL: missingPassword.toString(),
        },
        readState: () => assert.fail("Unexpected connection"),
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
      readExpected: () => repository,
    }),
    /could not verify readiness/,
  );
  const run = (phase, state) =>
    runStagingMigrationGate({
      phase,
      environment: { DATABASE_URL: url, DIRECT_URL: url },
      readState: async (_env, options) => {
        assert.equal(options.snapshotStorage, true);
        assert.equal(options.ledgerOnly, phase === "preflight");
        return state;
      },
      readExpected: () => repository,
    });
  assert.deepEqual(await run("preflight", fixture("preflight")), {
    status: "pending",
    pending: 10,
  });
  assert.deepEqual(await run("postflight", staged), {
    status: "current",
    pending: 0,
  });
  await assert.rejects(
    run("preflight", { rows: [{ ...row, checksum: "b".repeat(64) }] }),
    /blocked an inconsistent schema or ledger/,
  );
  await assert.rejects(
    run("postflight", { ...staged, available: false }),
    /blocked an inconsistent schema or ledger/,
  );
  // The metadata-only staging backup cannot cover a newly created object
  // or a changed bucket. Reject either before and after migration writes.
  for (const phase of ["preflight", "postflight"]) {
    for (const snapshotStorageReady of [false, undefined]) {
      await assert.rejects(
        run(phase, { ...fixture(phase), snapshotStorageReady }),
        /blocked an inconsistent schema or ledger/,
      );
    }
  }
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
      readState: async (_env, options) => {
        assert.equal(options.snapshotStorage, undefined);
        return { ...staged, snapshotStorageReady: false };
      },
      readExpected: () => repository,
    }),
    "ready",
  );
  await assert.rejects(
    runHostedSchemaGate({
      environment: {
        ...receiver,
        DATABASE_URL: receiver.DATABASE_URL.replace(stagingRef, productionRef),
      },
      readState: async () => staged,
      readExpected: () => repository,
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
          readState: async () => staged,
          readExpected: () => repository,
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
      readExpected: () => repository,
    }),
    /could not verify deployment context/,
  );
});

test("a reviewed direct runtime connection with a non-postgres role is valid", async () => {
  const environment = hostedEnvironment("preview");
  environment.DATABASE_URL = `postgresql://dentalflow_runtime:synthetic@db.${stagingRef}.supabase.co:5432/postgres?sslmode=verify-full`;
  assert.equal(
    await runHostedSchemaGate({
      environment,
      readState: async () => staged,
      readExpected: () => repository,
    }),
    "ready",
  );
});

test("manual staging inspection cannot run the write steps without an explicit yes", () => {
  const workflow = readFileSync(
    new URL(
      "../.github/workflows/staging-prisma-migrations.yml",
      import.meta.url,
    ),
    "utf8",
  );
  const write = workflow.slice(
    workflow.indexOf("- name: Apply pending Prisma migrations"),
  );
  assert.match(
    write,
    /if: inputs.confirm_staging_migration == 'yes'\s+env:\s+GH_TOKEN:[^\n]+\s+run: \|\s+test [^\n]+commits\/master[^\n]+\s+unset GH_TOKEN\s+node scripts\/staging-recovery-check.mjs\s+npx prisma migrate deploy/,
  );
  assert.match(workflow, /BACKUP_STARTED_UTC: .*inputs.backup_started_utc/);
  assert.match(
    workflow,
    /CONFIRM_VERIFIED_RECOVERY: .*inputs.confirm_verified_recovery/,
  );
});

test("only the reviewed staging reversal survives the pinned history checks", () => {
  for (const phase of ["preflight", "postflight"]) {
    const state = fixture(phase);
    const dates = [
      "2026-11-21T05:18:50.925285Z",
      "2026-11-20T19:02:51.955325Z",
      "2026-11-20T19:11:55.601108Z",
    ];
    state.rows = state.rows.map((r, i) =>
      r.finished_at === null
        ? r
        : {
            ...r,
            finished_at:
              dates[i - 50] ??
              new Date(
                Date.parse(i < 50 ? "2026-11-01" : "2026-12-01") + i * 1000,
              ).toISOString(),
          },
    );
    const status = () => assessStagingHistory(repository, state, phase).status;
    assert.equal(status(), phase === "preflight" ? "pending" : "current");
    state.rows[50].finished_at = "2026-11-21T05:18:51Z";
    assert.equal(status(), "blocked");
    state.rows[50].finished_at = dates[0];
    state.rows[55].finished_at = "2026-11-22";
    assert.equal(status(), "blocked");
  }
});
