import { isStagingBillingTarget } from "../../billing/lib/staging-webhook-target";
import { platformCampaignOperatorIds } from "./platform-campaign-authorization";

export function couponDraftOperatorIds(
  env: Record<string, string | undefined>,
) {
  if (
    env.DENTALFLOW_PLATFORM_COUPON_DRAFTS_ENABLED !== "true" ||
    !isStagingBillingTarget(env)
  ) {
    return [];
  }
  const campaignIds = platformCampaignOperatorIds(env);
  const configured = (env.DENTALFLOW_PLATFORM_COUPON_DRAFTS_USER_IDS ?? "")
    .split(",")
    .map((value) => value.trim());
  if (configured.some((id) => !id || !campaignIds.includes(id))) return [];
  return Array.from(new Set(configured));
}
