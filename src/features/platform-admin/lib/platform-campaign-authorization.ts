import { platformAdminIds } from "./authorization";

type OperatorEnvironment = Record<string, string | undefined>;

export function platformCampaignOperatorIds(env: OperatorEnvironment) {
  if (env.DENTALFLOW_PLATFORM_CAMPAIGNS_ENABLED !== "true") return [];
  const administrators = platformAdminIds(env);
  const configured = (env.DENTALFLOW_PLATFORM_CAMPAIGNS_USER_IDS ?? "")
    .split(",")
    .map((value) => value.trim());
  if (
    !configured.length ||
    configured.some((id) => !id || !administrators.includes(id))
  ) {
    return [];
  }
  return Array.from(new Set(configured));
}
