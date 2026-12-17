const stagingProject = "zlloccntplmjtmqpntiy";

export const STAGING_BILLING_VERIFIED_MARKER =
  "DentalFlow staging — isolated database target verified";

export function isStagingWebhookTarget(databaseUrl?: string, keyId?: string) {
  if (!databaseUrl || !keyId?.startsWith("rzp_test_")) return false;
  try {
    const url = new URL(databaseUrl);
    const parameters = Array.from(url.searchParams.keys());
    return (
      url.protocol === "postgresql:" &&
      /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) &&
      url.username.split(".").at(-1) === stagingProject &&
      (url.port === "6543" || url.port === "5432") &&
      url.pathname === "/postgres" &&
      url.hash === "" &&
      new Set(parameters).size === parameters.length &&
      (!url.searchParams.has("schema") ||
        url.searchParams.get("schema") === "public") &&
      parameters.every((key) =>
        [
          "pgbouncer",
          "connection_limit",
          "pool_timeout",
          "connect_timeout",
          "sslmode",
          "schema",
        ].includes(key),
      )
    );
  } catch {
    return false;
  }
}

export function isStagingBillingTarget(
  env: Record<string, string | undefined>,
) {
  return (
    env.VERCEL_ENV === "preview" &&
    env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") ===
      `https://${stagingProject}.supabase.co` &&
    isStagingWebhookTarget(env.DATABASE_URL, env.RAZORPAY_KEY_ID)
  );
}
