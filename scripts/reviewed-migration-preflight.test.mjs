import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runReviewedMigrationPreflight } from "./reviewed-migration-preflight.mjs";

const revision = "a".repeat(40);
const environment = {
  GITHUB_REF: "refs/heads/master",
  GITHUB_SHA: revision,
  REVIEWED_MIGRATION_COMMIT: revision,
  EXPECTED_PENDING_MIGRATIONS: "27",
};

const production = "--production-migration-preflight";
const staging = "--staging-migration-preflight";

test("reviewed preflight accepts only the exact planned pending count", async () => {
  for (const mode of [production, staging]) {
    assert.deepEqual(
      await runReviewedMigrationPreflight({
        mode,
        environment,
        readGate: async (options) => {
          assert.equal(options.phase, "preflight");
          assert.equal(options.environment, environment);
          return { status: "pending", pending: 27 };
        },
      }),
      { pending: 27 },
    );
  }
});

test("stale or malformed scope fails before a database connection", async () => {
  for (const change of [
    { GITHUB_REF: "refs/heads/preview" },
    { GITHUB_SHA: "b".repeat(40) },
    { REVIEWED_MIGRATION_COMMIT: "" },
    { REVIEWED_MIGRATION_COMMIT: "master" },
    { EXPECTED_PENDING_MIGRATIONS: "0" },
    { EXPECTED_PENDING_MIGRATIONS: "2e1" },
    { EXPECTED_PENDING_MIGRATIONS: "027" },
    { EXPECTED_PENDING_MIGRATIONS: "1000000000000000000" },
  ]) {
    await assert.rejects(
      runReviewedMigrationPreflight({
        mode: production,
        environment: { ...environment, ...change },
        readGate: async () => ({ status: "pending", pending: 27 }),
      }),
      /stale reviewed migration scope/,
    );
  }
});

test("never accept a changed inventory or blocked ledger", async () => {
  for (const result of [
    { status: "pending", pending: 26 },
    { status: "pending", pending: 28 },
    { status: "blocked", pending: 27 },
    { status: "current", pending: 0 },
    undefined,
  ]) {
    await assert.rejects(
      runReviewedMigrationPreflight({
        mode: staging,
        environment,
        readGate: async () => result,
      }),
      /differs from the reviewed scope/,
    );
  }
});

test("unknown targets cannot be dispatched", async () => {
  await assert.rejects(
    runReviewedMigrationPreflight({
      mode: "constructor",
      environment,
      readGate: async () => ({ status: "pending", pending: 27 }),
    }),
    /Unrecognized reviewed migration target/,
  );
});

test("both hosted workflows validate reviewed scope before migration writes", () => {
  for (const target of ["production", "staging"]) {
    const workflow = readFileSync(
      new URL(
        `../.github/workflows/${target}-prisma-migrations.yml`,
        import.meta.url,
      ),
      "utf8",
    );
    const check = workflow.indexOf("scripts/reviewed-migration-preflight.mjs");
    const deploy = workflow.indexOf("npx prisma migrate deploy");
    assert.ok(check >= 0 && deploy > check);
    assert.match(workflow, /reviewed_commit:/);
    assert.match(workflow, /expected_pending_migrations:/);
    assert.match(workflow, /git rev-parse HEAD/);
    assert.match(workflow, /persist-credentials: false/);
    assert.doesNotMatch(workflow, /migrate\s+resolve/);
    if (target === "production") {
      assert.match(
        workflow,
        /confirm_recovery_and_staging_acceptance == 'yes'/,
      );
    }
  }
});
