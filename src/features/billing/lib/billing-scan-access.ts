import { timingSafeEqual } from "node:crypto";

import { isStagingBillingTarget } from "./staging-webhook-target";

export function billingScanAccess(
  authorization: string | null,
  env: Record<string, string | undefined>,
): 401 | 503 | 200 {
  const expected = env.BILLING_NOTIFICATION_CRON_SECRET ?? "";
  const supplied = authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : "";
  const secret = Buffer.from(expected);
  const token = Buffer.from(supplied);
  if (
    expected.length < 32 ||
    secret.length !== token.length ||
    !timingSafeEqual(secret, token)
  ) {
    return 401;
  }
  return env.DENTALFLOW_BILLING_SCAN_ENABLED === "true" &&
    isStagingBillingTarget(env)
    ? 200
    : 503;
}

export function billingDeliveryAccess(
  authorization: string | null,
  env: Record<string, string | undefined>,
): 401 | 503 | 200 {
  return billingScanAccess(authorization, {
    ...env,
    BILLING_NOTIFICATION_CRON_SECRET: env.BILLING_DELIVERY_CRON_SECRET,
    DENTALFLOW_BILLING_SCAN_ENABLED: env.DENTALFLOW_BILLING_DELIVERY_ENABLED,
  });
}
