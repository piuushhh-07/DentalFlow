import { auditOperatorIds } from "./audit-history";
import { platformAdminIds } from "./authorization";
import { platformCampaignOperatorIds } from "./platform-campaign-authorization";
import { receiptOperatorIds } from "./recorded-receipts";

export function overviewNavigation(
  env: Record<string, string | undefined>,
  userId: string,
) {
  if (!platformAdminIds(env).includes(userId)) return [];
  return [
    {
      label: "Clinic directory",
      description: "Review clinic accounts and subscription status.",
      href: "/platform-admin/clinics",
      enabled: env.DENTALFLOW_PLATFORM_CLINIC_DIRECTORY_ENABLED === "true",
    },
    {
      label: "Campaigns",
      description: "Manage announcements and permitted commercial controls.",
      href: "/platform-admin/campaigns",
      enabled: platformCampaignOperatorIds(env).includes(userId),
    },
    {
      label: "Billing analytics",
      description: "Review recorded payments, trends and reconciliation.",
      href: "/platform-admin/receipts",
      enabled: receiptOperatorIds(env).includes(userId),
    },
    {
      label: "Audit history",
      description: "Review recorded operator access and changes.",
      href: "/platform-admin/audit",
      enabled: auditOperatorIds(env).includes(userId),
    },
  ]
    .filter((item) => item.enabled)
    .map(({ label, description, href }) => ({ label, description, href }));
}
