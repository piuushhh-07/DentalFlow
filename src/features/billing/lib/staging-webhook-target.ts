const stagingProject = "zlloccntplmjtmqpntiy";

export function isStagingWebhookTarget(databaseUrl?: string, keyId?: string) {
  if (!databaseUrl || !keyId?.startsWith("rzp_test_")) return false;
  try {
    const url = new URL(databaseUrl);
    return (
      url.protocol === "postgresql:" &&
      /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) &&
      url.username.split(".").at(-1) === stagingProject &&
      (url.port === "6543" || url.port === "5432") &&
      url.pathname === "/postgres" &&
      Array.from(url.searchParams.keys()).every((key) =>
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

export function isStagingBillingTarget(env: {
  VERCEL_ENV?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  DATABASE_URL?: string;
  RAZORPAY_KEY_ID?: string;
}) {
  return (
    env.VERCEL_ENV === "preview" &&
    env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") ===
      `https://${stagingProject}.supabase.co` &&
    isStagingWebhookTarget(env.DATABASE_URL, env.RAZORPAY_KEY_ID)
  );
}
