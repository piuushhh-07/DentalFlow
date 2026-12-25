import { checkMigrationApply } from "./check-migration-apply.mjs";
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

const point = "2026-12-21T08:00:00Z";
const apply = {
  ...environment,
  GITHUB_REPOSITORY: "piuushhh-07/DentalFlow",
  GH_TOKEN: "test-only",
  CONFIRM_RECOVERY_AND_STAGING_ACCEPTANCE: "yes",
  RECOVERY_POINT_UTC: point,
};
const ref = {
  ref: environment.GITHUB_REF,
  object: { type: "commit", sha: revision },
};
const live = async (url, options) => {
  assert.equal(
    url,
    "https://api.github.com/repos/piuushhh-07/DentalFlow/git/ref/heads/master",
  );
  assert.equal(options.redirect, "error");
  assert.equal(options.headers.Authorization, "Bearer test-only");
  assert.ok(options.signal instanceof AbortSignal);
  return Response.json(ref);
};
test("production checks the common point after the live branch lookup", async () => {
  const now = Date.parse(point);
  await checkMigrationApply("production", apply, live, () => now + 3599999);
  for (const stamp of [
    undefined,
    "bad",
    "2026-12-21",
    "2026-12-21T08:00:01Z",
    "2026-12-21T08:00:00+00:00",
  ]) {
    await assert.rejects(
      checkMigrationApply(
        "production",
        { ...apply, RECOVERY_POINT_UTC: stamp },
        live,
        () => now,
      ),
      /recovery evidence/,
    );
  }
  let instant = now;
  await assert.rejects(
    checkMigrationApply(
      "production",
      apply,
      async (...args) => {
        instant += 3600000;
        return live(...args);
      },
      () => instant,
    ),
    /stale/,
  );
  await assert.rejects(
    checkMigrationApply(
      "production",
      { ...apply, CONFIRM_RECOVERY_AND_STAGING_ACCEPTANCE: "no" },
      live,
      () => now,
    ),
    /recovery evidence/,
  );
});

test("reject changed master, invalid target, redirects and unavailable GitHub", async () => {
  const verify = (request, env = apply, target = "production") =>
    checkMigrationApply(target, env, request, () => Date.parse(point));
  for (const changes of [
    { GH_TOKEN: "" },
    { GITHUB_REPOSITORY: "other/repo" },
    { GITHUB_REF: "refs/heads/other" },
    { REVIEWED_MIGRATION_COMMIT: "b".repeat(40) },
  ]) {
    await assert.rejects(verify(live, { ...apply, ...changes }), /context/);
  }
  await assert.rejects(verify(live, apply, "unknown"), /context/);
  for (const response of [
    new Response(null, { status: 302 }),
    new Response(null, { status: 403 }),
    Response.json({}),
    Response.json({ ...ref, ref: "refs/heads/other" }),
    Response.json({ ...ref, object: { type: "commit", sha: "b".repeat(40) } }),
    Response.json({ ...ref, object: { type: "tag", sha: revision } }),
    new Response("invalid"),
  ]) {
    await assert.rejects(verify(async () => response));
  }
  await assert.rejects(
    verify(async () => {
      throw new Error("offline");
    }),
    /offline/,
  );
});

test("staging retains its own snapshot and exact inventory checks", async () => {
  const env = {
    ...apply,
    EXPECTED_PENDING_MIGRATIONS: "10",
    BACKUP_STARTED_UTC: point,
    CONFIRM_VERIFIED_RECOVERY: "yes",
  };
  const check = (overrides) =>
    checkMigrationApply("staging", { ...env, ...overrides }, live, () =>
      Date.parse(point),
    );
  await check({});
  for (const changes of [
    { BACKUP_STARTED_UTC: undefined },
    { CONFIRM_VERIFIED_RECOVERY: "no" },
    { EXPECTED_PENDING_MIGRATIONS: "27" },
  ])
    await assert.rejects(check(changes), /staging recovery/);
});

test("production checks freshness and removes the token immediately before the only write", () => {
  const yaml = readFileSync(
    new URL(
      "../.github/workflows/production-prisma-migrations.yml",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(
    yaml,
    /recovery_point_utc:\s+description: [^\n]+\s+required: true/,
  );
  assert.match(yaml, /RECOVERY_POINT_UTC: .*inputs.recovery_point_utc/);
  assert.match(
    yaml,
    /CONFIRM_RECOVERY_AND_STAGING_ACCEPTANCE: .*inputs.confirm_recovery_and_staging_acceptance/,
  );
  assert.match(
    yaml,
    /node scripts\/check-migration-apply\.mjs production\s+unset GH_TOKEN\s+npx prisma migrate deploy/,
  );
  assert.equal(yaml.match(/prisma migrate deploy/g)?.length, 1);
});
