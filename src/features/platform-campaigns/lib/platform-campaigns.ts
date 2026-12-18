import type { PrismaClient } from "@prisma/client";
import { z } from "zod";

export const platformCampaignKinds = ["ANNOUNCEMENT", "PROMOTION"] as const;
export type PlatformCampaignKind = (typeof platformCampaignKinds)[number];

const campaignInputSchema = z
  .object({
    kind: z.enum(platformCampaignKinds),
    title: z.string().trim().min(3).max(120),
    body: z.string().trim().min(3).max(1000),
    startsOn: z.string(),
    endsOn: z.string(),
  })
  .strict();

export type PlatformCampaignInput = {
  kind: PlatformCampaignKind;
  title: string;
  body: string;
  startsAt: Date;
  endsAt: Date;
};

function indiaDate(value: string, endOfDay: boolean) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = endOfDay ? "23:59:59.999" : "00:00:00.000";
  const timestamp = Date.parse(`${value}T${time}+05:30`);
  const indiaDate = new Date(timestamp + 19_800_000);
  if (
    !Number.isFinite(timestamp) ||
    !Number.isFinite(indiaDate.getTime()) ||
    indiaDate.toISOString().slice(0, 10) !== value
  ) {
    return null;
  }
  return new Date(timestamp);
}

export function parsePlatformCampaignInput(value: unknown, now = new Date()) {
  const parsed = campaignInputSchema.safeParse(value);
  if (!parsed.success || !Number.isFinite(now.getTime())) {
    return { success: false as const };
  }

  const startsAt = indiaDate(parsed.data.startsOn, false);
  const endsAt = indiaDate(parsed.data.endsOn, true);
  const indiaNow = new Date(now.getTime() + 19_800_000);
  if (!Number.isFinite(indiaNow.getTime())) return { success: false as const };
  const todayInIndia = indiaNow.toISOString().slice(0, 10);
  const maxDuration = 90 * 86_400_000;
  if (
    !startsAt ||
    !endsAt ||
    parsed.data.startsOn < todayInIndia ||
    parsed.data.endsOn < parsed.data.startsOn ||
    startsAt.getTime() > now.getTime() + maxDuration ||
    endsAt.getTime() <= now.getTime() ||
    endsAt.getTime() - startsAt.getTime() > maxDuration
  ) {
    return { success: false as const };
  }

  return {
    success: true as const,
    data: {
      kind: parsed.data.kind,
      title: parsed.data.title,
      body: parsed.data.body,
      startsAt,
      endsAt,
    } satisfies PlatformCampaignInput,
  };
}

export type PlatformCampaign = {
  campaignId: string;
  version: number;
  kind: PlatformCampaignKind;
  title: string;
  body: string;
  startsAt: Date;
  endsAt: Date;
  state: "PUBLISHED" | "CANCELLED";
};

export async function readPlatformCampaignHistory(
  db: Pick<PrismaClient, "$queryRaw">,
) {
  return db.$queryRaw<PlatformCampaign[]>`
    SELECT latest."campaignId", latest.version, latest.kind, latest.title,
           latest.body, latest."startsAt", latest."endsAt", latest.state
    FROM (
      SELECT DISTINCT ON ("campaignId")
             "campaignId", version, kind, title, body, "startsAt", "endsAt", state
      FROM public.platform_campaign_revisions
      ORDER BY "campaignId", version DESC
    ) latest
    ORDER BY latest."startsAt" DESC, latest."campaignId" DESC
    LIMIT 100
  `;
}

export async function readActivePlatformCampaigns(
  db: Pick<PrismaClient, "$queryRaw">,
  now = new Date(),
) {
  if (!Number.isFinite(now.getTime())) {
    throw new Error("Invalid campaign observation time.");
  }
  return db.$queryRaw<
    Array<
      Pick<
        PlatformCampaign,
        "campaignId" | "kind" | "title" | "body" | "endsAt"
      >
    >
  >`
    SELECT latest."campaignId", latest.kind, latest.title, latest.body,
           latest."endsAt"
    FROM (
      SELECT DISTINCT ON ("campaignId")
             "campaignId", kind, title, body, "startsAt", "endsAt", state
      FROM public.platform_campaign_revisions
      ORDER BY "campaignId", version DESC
    ) latest
    WHERE latest.state = 'PUBLISHED'
      AND latest."startsAt" <= ${now}
      AND latest."endsAt" > ${now}
    ORDER BY latest."startsAt" DESC, latest."campaignId" DESC
    LIMIT 10
  `;
}
