export type ReadinessResult = Readonly<{
  status: 200 | 503;
  body: Readonly<{
    status: "ok" | "degraded";
    checks: Readonly<{ database: "ok" | "unavailable" }>;
  }>;
}>;

const defaultDatabaseTimeoutMs = 5_000;

function classifyProbeError(error: unknown) {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return "unclassified";
  }

  switch (error.code) {
    case "P1000":
    case "28P01":
      return "authentication";
    case "P1001":
    case "ECONNREFUSED":
    case "ENOTFOUND":
      return "connection";
    case "P1002":
    case "ETIMEDOUT":
      return "connection_timeout";
    case "P2024":
      return "pool_timeout";
    case "P2028":
      return "transaction";
    case "SELF_SIGNED_CERT_IN_CHAIN":
    case "UNABLE_TO_VERIFY_LEAF_SIGNATURE":
    case "CERT_HAS_EXPIRED":
      return "certificate";
    default:
      return "unclassified";
  }
}

export async function evaluateReadiness(
  checkDatabase: (markTransactionStarted: () => void) => Promise<unknown>,
  timeoutMs = defaultDatabaseTimeoutMs,
): Promise<ReadinessResult> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const startedAt = performance.now();
  const deadline = Symbol("readiness deadline");
  let transactionStarted = false;
  try {
    await Promise.race([
      checkDatabase(() => {
        transactionStarted = true;
      }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(deadline), timeoutMs);
      }),
    ]);
    return {
      status: 200,
      body: { status: "ok", checks: { database: "ok" } },
    };
  } catch (error) {
    console.warn("[database-readiness]", {
      outcome: error === deadline ? "deadline" : "probe_error",
      ...(error === deadline ? {} : { category: classifyProbeError(error) }),
      transactionStarted,
      elapsedMs: Math.round(performance.now() - startedAt),
    });
    return {
      status: 503,
      body: { status: "degraded", checks: { database: "unavailable" } },
    };
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
