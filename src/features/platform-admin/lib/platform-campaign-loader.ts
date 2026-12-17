import "server-only";

import { notFound } from "next/navigation";

import { prisma } from "@/lib/db/prisma";
import { readPlatformCampaignHistory } from "@/features/platform-campaigns/lib/platform-campaigns";

import { couponDraftOperatorIds } from "./coupon-draft-authorization";
import { platformCampaignOperatorIds } from "./platform-campaign-authorization";
import { requirePlatformAdmin } from "./server-auth";

export async function loadPlatformCampaigns() {
  const operatorIds = platformCampaignOperatorIds(process.env);
  if (operatorIds.length === 0) notFound();
  const actor = await requirePlatformAdmin(
    "VIEW_PLATFORM_CAMPAIGNS",
    operatorIds,
  );
  const campaigns = await readPlatformCampaignHistory(prisma);
  const couponDrafts = couponDraftOperatorIds(process.env).includes(
    actor.userId,
  )
    ? (
        await prisma.platformCouponDraft.findMany({
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 100,
          select: {
            code: true,
            version: true,
            actorUserId: true,
            percent: true,
            state: true,
            planCodes: true,
            createdAt: true,
            startsAt: true,
            endsAt: true,
            maxRedemptions: true,
            firstSubscriptionOnly: true,
          },
        })
      ).map((draft) => ({
        ...draft,
        createdAt: draft.createdAt.toISOString(),
        startsAt: draft.startsAt.toISOString(),
        endsAt: draft.endsAt.toISOString(),
      }))
    : null;
  const now = new Date();
  return {
    campaigns,
    couponDrafts,
    now: now.toISOString(),
    todayInIndia: new Date(now.getTime() + 19_800_000)
      .toISOString()
      .slice(0, 10),
  };
}
