import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const runsUrl =
  "https://api.github.com/repos/piuushhh-07/DentalFlow/actions/workflows/production-health-monitor.yml/runs?event=schedule&branch=master&per_page=10";

export function describeMonitorCadence(runs, now = Date.now()) {
  if (!Array.isArray(runs) || !Number.isFinite(now)) {
    return { status: "unavailable", reason: "invalid_inventory" };
  }
  if (
    runs.some(
      (run) =>
        !run ||
        typeof run.event !== "string" ||
        typeof run.head_branch !== "string",
    )
  ) {
    return { status: "unavailable", reason: "invalid_inventory" };
  }
  const scheduled = runs
    .filter((run) => run?.event === "schedule" && run.head_branch === "master")
    .map((run) => ({ run, createdAt: Date.parse(run.created_at) }));
  if (
    scheduled.some(
      ({ createdAt }) => !Number.isFinite(createdAt) || createdAt > now,
    )
  ) {
    return { status: "unavailable", reason: "invalid_timestamp" };
  }
  const pendingStatuses = new Set([
    "queued",
    "in_progress",
    "requested",
    "waiting",
    "pending",
  ]);
  if (
    scheduled.some(({ run }) =>
      run.status === "completed"
        ? typeof run.conclusion !== "string" || !run.conclusion
        : !pendingStatuses.has(run.status) || run.conclusion !== null,
    )
  ) {
    return { status: "unavailable", reason: "invalid_run_status" };
  }
  scheduled.sort((a, b) => b.createdAt - a.createdAt);
  const latest = scheduled.find(({ run }) => run.status === "completed");
  // A fresh queue entry cannot clear a prior stall. Only a later
  // completed probe supplies new evidence about service health.
  if (
    scheduled.some(
      ({ run, createdAt }) =>
        run.status !== "completed" &&
        (!latest || createdAt >= latest.createdAt) &&
        now - createdAt > 15 * 60_000,
    )
  ) {
    return { status: "stale", reason: "scheduled_run_stalled" };
  }
  if (!latest) {
    return { status: "stale", reason: "no_completed_scheduled_run" };
  }
  if (now - latest.createdAt > 60 * 60_000) {
    return { status: "stale", reason: "completed_run_too_old" };
  }
  return latest.run.conclusion === "success"
    ? { status: "healthy", reason: "recent_success" }
    : { status: "failed", reason: "recent_run_unsuccessful" };
}

export function evaluateMonitorCadence(runs, now = Date.now()) {
  return describeMonitorCadence(runs, now).status;
}

export async function checkMonitorCadence({
  token,
  fetchImpl = fetch,
  now, // Default to the evaluation time in describeMonitorCadence after retries.
  log = () => {},
  maxAttempts = 3,
  retryDelayMs = 250,
}) {
  if (!token) return "unavailable";
  if (
    !Number.isInteger(maxAttempts) ||
    maxAttempts < 1 ||
    maxAttempts > 5 ||
    !Number.isFinite(retryDelayMs) ||
    retryDelayMs < 0 ||
    retryDelayMs > 5_000
  ) {
    return "unavailable";
  }
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetchImpl(runsUrl, {
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${token}`,
          "x-github-api-version": "2022-11-28",
        },
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) {
        const data = await response.json();
        const result = describeMonitorCadence(data?.workflow_runs, now);
        log(`Scheduled health-monitor reason: ${result.reason}`);
        return result.status;
      }
      if (
        attempt < maxAttempts &&
        (response.status === 429 ||
          (response.status >= 500 && response.status <= 599))
      ) {
        await new Promise((resolve) =>
          setTimeout(resolve, retryDelayMs * attempt),
        );
        continue;
      }
      return "unavailable";
    } catch {
      if (attempt < maxAttempts) {
        await new Promise((resolve) =>
          setTimeout(resolve, retryDelayMs * attempt),
        );
        continue;
      }
      return "unavailable";
    }
  }
  return "unavailable";
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  const result = await checkMonitorCadence({
    token: process.env.GITHUB_TOKEN,
    log: console.log,
  });
  console.log(`Scheduled production monitor cadence: ${result}`);
  if (result !== "healthy") process.exitCode = 1;
}
