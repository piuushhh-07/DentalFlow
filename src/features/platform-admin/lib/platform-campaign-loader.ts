import "server-only";

import { notFound } from "next/navigation";

import { prisma } from "@/lib/db/prisma";
import { readPlatformCampaignHistory } from "@/features/platform-campaigns/lib/platform-campaigns";

import { platformCampaignOperatorIds } from "./platform-campaign-authorization";
import { requirePlatformAdmin } from "./server-auth";

export async function loadPlatformCampaigns() {
  const operatorIds = platformCampaignOperatorIds(process.env);
  if (operatorIds.length === 0) notFound();
  await requirePlatformAdmin("VIEW_PLATFORM_CAMPAIGNS", operatorIds);
  const campaigns = await readPlatformCampaignHistory(prisma);
  const now = new Date();
  return {
    campaigns,
    now: now.toISOString(),
    todayInIndia: new Date(now.getTime() + 19_800_000)
      .toISOString()
      .slice(0, 10),
  };
}
