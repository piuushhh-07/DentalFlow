export type ReadinessResult = Readonly<{
  status: 200 | 503;
  body: Readonly<{
    status: "ok" | "degraded";
    checks: Readonly<{ database: "ok" | "unavailable" }>;
  }>;
}>;

const defaultDatabaseTimeoutMs = 5_000;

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
