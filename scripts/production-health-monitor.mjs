import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HEALTH_CHECKS = [
  {
    path: "/api/health/live",
    expected: (body) => body?.status === "ok",
  },
  {
    path: "/api/health",
    expected: (body) =>
      body?.status === "ok" && body?.checks?.database === "ok",
  },
];

export async function runProductionHealthChecks({
  baseUrl,
  fetchImpl = fetch,
  timeoutMs = 10_000,
  log = console.log,
}) {
  if (!baseUrl) {
    throw new Error("PRODUCTION_BASE_URL is required.");
  }

  for (const check of HEALTH_CHECKS) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      let response;
      try {
        response = await fetchImpl(new URL(check.path, baseUrl), {
          headers: { accept: "application/json" },
          redirect: "error",
          signal: controller.signal,
        });
      } catch {
        const reason = controller.signal.aborted ? "timeout" : "request failed";
        throw new Error(`${check.path} (${reason}).`);
      }
      const body = await response.json().catch(() => null);

      if (!response.ok || !check.expected(body)) {
        throw new Error(
          `${check.path} failed its health contract (HTTP ${response.status}).`,
        );
      }

      log(`PASS ${check.path} (HTTP ${response.status})`);
    } finally {
      clearTimeout(timeout);
    }
  }
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  runProductionHealthChecks({
    baseUrl: process.env.PRODUCTION_BASE_URL,
  }).catch((error) => {
    process.stderr.write(`Production health check failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}
