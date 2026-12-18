import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const modes = {
  "--production-migration-preflight": "runProductionMigrationGate",
  "--staging-migration-preflight": "runStagingMigrationGate",
};

export async function runReviewedMigrationPreflight({
  mode,
  environment = process.env,
  readGate,
} = {}) {
  if (!Object.hasOwn(modes, mode)) {
    throw new Error("Unrecognized reviewed migration target.");
  }
  const revision = environment.REVIEWED_MIGRATION_COMMIT;
  const planned = environment.EXPECTED_PENDING_MIGRATIONS;
  if (
    environment.GITHUB_REF !== "refs/heads/master" ||
    typeof revision !== "string" ||
    !/^[a-f0-9]{40}$/.test(revision) ||
    revision !== environment.GITHUB_SHA ||
    typeof planned !== "string" ||
    !/^[1-9][0-9]*$/.test(planned) ||
    !Number.isSafeInteger(Number(planned))
  ) {
    throw new Error("Missing or stale reviewed migration scope.");
  }
  const gate =
    readGate ?? (await import("./hosted-schema-gate.mjs"))[modes[mode]];
  const result = await gate({ environment, phase: "preflight" });
  if (result?.status !== "pending" || result.pending !== Number(planned)) {
    throw new Error("Migration inventory differs from the reviewed scope.");
  }
  return { pending: result.pending };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const result = await runReviewedMigrationPreflight({
      mode: process.argv[2],
    });
    console.log(
      `Reviewed migration preflight passed: ${result.pending} pending.`,
    );
  } catch {
    console.error("Reviewed migration preflight failed; do not migrate.");
    process.exitCode = 1;
  }
}
