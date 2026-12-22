import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkStagingRecovery } from "./staging-recovery-check.mjs";

const repository = "piuushhh-07/DentalFlow";

// Run after ledger checks and environment approval. Queuing can invalidate
// both the reviewed revision and the owner's verified common recovery point.
export async function checkMigrationApply(
  target,
  env,
  request = fetch,
  clock = Date.now,
) {
  if (
    !["production", "staging"].includes(target) ||
    env.GITHUB_REPOSITORY !== repository ||
    env.GITHUB_REF !== "refs/heads/master" ||
    !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? "") ||
    env.REVIEWED_MIGRATION_COMMIT !== env.GITHUB_SHA ||
    !env.GH_TOKEN
  )
    throw new Error("Invalid migration apply context.");

  const response = await request(
    `https://api.github.com/repos/${repository}/git/ref/heads/master`,
    {
      headers: {
        Authorization: `Bearer ${env.GH_TOKEN}`,
        "Cache-Control": "no-cache",
      },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) throw new Error("Cannot verify master.");
  const head = await response.json();
  if (
    head?.ref !== env.GITHUB_REF ||
    head.object?.type !== "commit" ||
    head.object.sha !== env.GITHUB_SHA
  )
    throw new Error("Master differs from the reviewed revision.");

  const now = clock();
  if (target === "staging") return checkStagingRecovery(env, now);
  // This checks the age of an attested point. It cannot prove recoverability.
  const stamp = env.RECOVERY_POINT_UTC;
  const point = Date.parse(stamp);
  if (
    env.CONFIRM_RECOVERY_AND_STAGING_ACCEPTANCE !== "yes" ||
    !Number.isFinite(now) ||
    !Number.isFinite(point) ||
    new Date(point).toISOString().replace(".000Z", "Z") !== stamp ||
    point > now ||
    now - point >= 3600000
  )
    throw new Error("Missing, stale or invalid production recovery evidence.");
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  checkMigrationApply(process.argv[2], process.env).catch(() => {
    console.error(
      "Migration blocked. Recheck master and verified recovery freshness.",
    );
    process.exitCode = 1;
  });
}
