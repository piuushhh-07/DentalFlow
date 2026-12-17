import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const runsUrl =
  "https://api.github.com/repos/piuushhh-07/DentalFlow/actions/workflows/production-health-monitor.yml/runs?event=schedule&branch=master&per_page=10";

export function evaluateMonitorCadence(runs, now = Date.now()) {
  if (!Array.isArray(runs) || !Number.isFinite(now)) return "unavailable";
  const scheduled = runs
    .filter((run) => run?.event === "schedule" && run.head_branch === "master")
    .map((run) => ({ run, createdAt: Date.parse(run.created_at) }));
  if (
    scheduled.some(
      ({ createdAt }) => !Number.isFinite(createdAt) || createdAt > now,
    )
  ) {
    return "unavailable";
  }
  scheduled.sort((a, b) => b.createdAt - a.createdAt);
  const newest = scheduled[0];
  // A stalled newer run must not be masked by an earlier green result.
  if (
    newest &&
    newest.run.status !== "completed" &&
    now - newest.createdAt > 15 * 60_000
  ) {
    return "stale";
  }
  const latest = scheduled.find(({ run }) => run.status === "completed");
  if (!latest || now - latest.createdAt > 60 * 60_000) return "stale";
  return latest.run.conclusion === "success" ? "healthy" : "failed";
}

export async function checkMonitorCadence({
  token,
  fetchImpl = fetch,
  now = Date.now(),
}) {
  if (!token) return "unavailable";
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
    if (!response.ok) return "unavailable";
    const data = await response.json();
    return evaluateMonitorCadence(data?.workflow_runs, now);
  } catch {
    return "unavailable";
  }
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  const result = await checkMonitorCadence({ token: process.env.GITHUB_TOKEN });
  console.log(`Scheduled production monitor cadence: ${result}`);
  if (result !== "healthy") process.exitCode = 1;
}
