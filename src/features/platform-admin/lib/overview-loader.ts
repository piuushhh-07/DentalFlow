import "server-only";

import { prisma } from "@/lib/db/prisma";

import { readBillingNotificationHealth } from "./billing-notification-health";
import { overviewNavigation } from "./overview-navigation";
import { readPlatformOverview } from "./overview-repository";
import { requirePlatformAdmin } from "./server-auth";
import { readWebhookBacklog } from "./webhook-backlog";

export async function loadPlatformOverview() {
  const actor = await requirePlatformAdmin("VIEW_OVERVIEW");
  const asOf = new Date();
  const [overview, webhookBacklog, notificationHealth] = await Promise.all([
    readPlatformOverview(prisma, asOf),
    readWebhookBacklog(prisma, asOf).catch(() => null),
    readBillingNotificationHealth(prisma, asOf).catch(() => null),
  ]);
  return {
    ...overview,
    webhookBacklog,
    notificationHealth,
    navigation: overviewNavigation(process.env, actor.userId),
    asOf,
  };
}
