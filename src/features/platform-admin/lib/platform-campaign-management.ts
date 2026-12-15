import type { Prisma } from "@prisma/client";
import { z } from "zod";

import type { PlatformCampaignInput } from "../../platform-campaigns/lib/platform-campaigns";

export type PlatformCampaignCreateOutcome = "created" | "denied";
export type PlatformCampaignCancelOutcome =
  "cancelled" | "not-found" | "denied" | "stale";

const cancellationInputSchema = z
  .object({
    campaignId: z.string().uuid(),
    expectedVersion: z.number().int().positive(),
    confirmed: z.literal(true),
  })
  .strict();

export type PlatformCampaignCancellationInput = z.infer<
  typeof cancellationInputSchema
>;

export function parsePlatformCampaignCancellationInput(value: unknown) {
  return cancellationInputSchema.safeParse(value);
}

type PlatformCampaignTransaction = Pick<
  Prisma.TransactionClient,
  "$queryRaw" | "platformCampaignRevision"
>;

async function lockCampaignOperator(
  tx: PlatformCampaignTransaction,
  actorUserId: string,
) {
  const grants = await tx.$queryRaw<Array<{ userId: string }>>`
    SELECT "userId" FROM public.platform_operator_grants
    WHERE "userId" = ${actorUserId}::uuid
      AND role = 'VIEWER' AND "revokedAt" IS NULL
    FOR UPDATE
  `;
  return grants.length === 1;
}

export async function createPlatformCampaign(
  tx: PlatformCampaignTransaction,
  actorUserId: string,
  campaignId: string,
  input: PlatformCampaignInput,
): Promise<PlatformCampaignCreateOutcome> {
  if (!(await lockCampaignOperator(tx, actorUserId))) return "denied";
  await tx.platformCampaignRevision.create({
    data: {
      campaignId,
      actorUserId,
      version: 1,
      kind: input.kind,
      title: input.title,
      body: input.body,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      state: "PUBLISHED",
      reason: "CREATED",
    },
    select: { id: true },
  });
  return "created";
}

export async function cancelPlatformCampaign(
  tx: PlatformCampaignTransaction,
  actorUserId: string,
  input: PlatformCampaignCancellationInput,
): Promise<PlatformCampaignCancelOutcome> {
  if (!(await lockCampaignOperator(tx, actorUserId))) return "denied";
  await tx.$queryRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${input.campaignId}::text, 0))
  `;
  const latest = await tx.$queryRaw<
    Array<{
      campaignId: string;
      version: number;
      kind: string;
      title: string;
      body: string;
      startsAt: Date;
      endsAt: Date;
      state: string;
    }>
  >`
    SELECT "campaignId", version, kind, title, body, "startsAt", "endsAt", state
    FROM public.platform_campaign_revisions
    WHERE "campaignId" = ${input.campaignId}::uuid
    ORDER BY version DESC
    LIMIT 1
    FOR UPDATE
  `;
  if (latest.length !== 1) return "not-found";
  const campaign = latest[0];
  if (
    campaign.version !== input.expectedVersion ||
    campaign.state !== "PUBLISHED"
  ) {
    return "stale";
  }

  await tx.platformCampaignRevision.create({
    data: {
      campaignId: campaign.campaignId,
      actorUserId,
      version: campaign.version + 1,
      kind: campaign.kind,
      title: campaign.title,
      body: campaign.body,
      startsAt: campaign.startsAt,
      endsAt: campaign.endsAt,
      state: "CANCELLED",
      reason: "CANCELLED",
    },
    select: { id: true },
  });
  return "cancelled";
}
