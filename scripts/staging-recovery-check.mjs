import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Custody and restore testing require an operator. This check bounds the
// declared snapshot age immediately before Prisma starts, including queue time.
export function checkStagingRecovery(env, now = Date.now()) {
  const start = env.BACKUP_STARTED_UTC;
  const at = Date.parse(start);
  if (
    env.GITHUB_REF !== "refs/heads/master" ||
    !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? "") ||
    env.GITHUB_SHA !== env.REVIEWED_MIGRATION_COMMIT ||
    env.EXPECTED_PENDING_MIGRATIONS !== "10" ||
    env.CONFIRM_VERIFIED_RECOVERY !== "yes" ||
    !Number.isFinite(now) ||
    !Number.isFinite(at) ||
    new Date(at).toISOString().replace(".000Z", "Z") !== start ||
    now < at ||
    now - at >= 3600000
  )
    throw new Error("Missing, stale or invalid staging recovery evidence.");
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  checkStagingRecovery(process.env);
