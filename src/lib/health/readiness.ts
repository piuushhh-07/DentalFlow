export type ReadinessResult = Readonly<{
  status: 200 | 503;
  body: Readonly<{
    status: "ok" | "degraded";
    checks: Readonly<{ database: "ok" | "unavailable" }>;
  }>;
}>;

const defaultDatabaseTimeoutMs = 5_000;

export async function evaluateReadiness(
  checkDatabase: () => Promise<unknown>,
  timeoutMs = defaultDatabaseTimeoutMs,
): Promise<ReadinessResult> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      checkDatabase(),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error("Database readiness probe timed out.")),
          timeoutMs,
        );
      }),
    ]);
    return {
      status: 200,
      body: { status: "ok", checks: { database: "ok" } },
    };
  } catch {
    // Do not expose database errors, connection details, or query text publicly.
    return {
      status: 503,
      body: { status: "degraded", checks: { database: "unavailable" } },
    };
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
