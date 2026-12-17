import "server-only";

import { prisma } from "@/lib/db/prisma";

import { overviewNavigation } from "./overview-navigation";
import { readPlatformOverview } from "./overview-repository";
import { requirePlatformAdmin } from "./server-auth";
import { readWebhookBacklog } from "./webhook-backlog";

export async function loadPlatformOverview() {
  const actor = await requirePlatformAdmin("VIEW_OVERVIEW");
  const asOf = new Date();
  const [overview, webhookBacklog] = await Promise.all([
    readPlatformOverview(prisma),
    readWebhookBacklog(prisma, asOf).catch(() => null),
  ]);
  return {
    ...overview,
    webhookBacklog,
    navigation: overviewNavigation(process.env, actor.userId),
    asOf,
  };
}
