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
      !["host", "port", "user", "service"].some((key) =>
        url.searchParams.has(key),
      )
    );
  } catch {
    return false;
  }
}
