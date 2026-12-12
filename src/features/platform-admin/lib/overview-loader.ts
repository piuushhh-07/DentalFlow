import "server-only";

import { prisma } from "@/lib/db/prisma";

import { readPlatformOverview } from "./overview-repository";
import { requirePlatformAdmin } from "./server-auth";
import { readWebhookBacklog } from "./webhook-backlog";

export async function loadPlatformOverview() {
  await requirePlatformAdmin("VIEW_OVERVIEW");
  const overview = await readPlatformOverview(prisma);
  const webhookBacklog = await readWebhookBacklog(prisma).catch(() => null);
  return { ...overview, webhookBacklog };
}
