import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PRODUCTION_ORIGIN = "https://dental-flow-brown.vercel.app";

export function verifiedProductionOrigin(value) {
  if (value !== PRODUCTION_ORIGIN && value !== `${PRODUCTION_ORIGIN}/`) {
    throw new Error("Production monitor requires its reviewed HTTPS origin.");
  }
  return PRODUCTION_ORIGIN;
}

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

  const failures = [];
  for (const check of HEALTH_CHECKS) {
    const startedAt = performance.now();
    const controller = new AbortController();
    let timeout;
    const deadline = new Promise((_, reject) => {
      timeout = setTimeout(() => {
        controller.abort();
        reject(new Error(`${check.path} (timeout).`));
      }, timeoutMs);
    });

    const probe = async () => {
      let response;
      try {
        response = await fetchImpl(new URL(check.path, baseUrl), {
          headers: {
            accept: "application/json",
            "cache-control": "no-cache, no-store",
          },
          cache: "no-store",
          redirect: "error",
          signal: controller.signal,
        });
      } catch {
        const reason = controller.signal.aborted ? "timeout" : "request failed";
        throw new Error(`${check.path} (${reason}).`);
      }
      // A cached success can conceal a real outage. Both health routes
      // explicitly advertise no-store; require that contract at the edge.
      const cacheControl = response.headers.get("cache-control") ?? "";
      const directives = cacheControl
        .split(",")
        .map((value) => value.trim().toLowerCase());
      const age = response.headers.get("age");
      if (
        response.ok &&
        (!directives.includes("no-store") ||
          (age !== null && !/^0+$/.test(age.trim())))
      ) {
        throw new Error(`${check.path} (unverified cache freshness).`);
      }
      // Neither an accepted/partial response nor a text fallback establishes
      // health. Reject it before reading an unexpected or stalled body.
      const mediaType = response.headers
        .get("content-type")
        ?.split(";", 1)[0]
        .trim()
        .toLowerCase();
      const validResponse =
        response.ok &&
        response.status === 200 &&
        mediaType === "application/json";
      const body = validResponse
        ? await response.json().catch(() => null)
        : null;
      if (controller.signal.aborted) {
        throw new Error(`${check.path} (timeout).`);
      }
      if (!check.expected(body)) {
        throw new Error(
          `${check.path} failed its health contract (HTTP ${response.status}).`,
        );
      }
      return response.status;
    };

    try {
      const status = await Promise.race([probe(), deadline]);
      const elapsedMs = Math.round(performance.now() - startedAt);
      log(`PASS ${check.path} (HTTP ${status}, ${elapsedMs}ms)`);
    } catch (error) {
      // Probe errors contain only fixed endpoint names and safe status labels.
      failures.push(error);
    } finally {
      clearTimeout(timeout);
    }
  }
  if (failures.length) {
    throw new Error(failures.map((error) => error.message).join("; "));
  }
}

if (
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  Promise.resolve()
    .then(() =>
      runProductionHealthChecks({
        baseUrl: verifiedProductionOrigin(process.env.PRODUCTION_BASE_URL),
      }),
    )
    .catch((error) => {
      process.stderr.write(
        `Production health check failed: ${error.message}\n`,
      );
      process.exitCode = 1;
    });
}
