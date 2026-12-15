"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/db/prisma";
import { parsePlatformCampaignInput } from "@/features/platform-campaigns/lib/platform-campaigns";

import { platformCampaignOperatorIds } from "./lib/platform-campaign-authorization";
import {
  cancelPlatformCampaign,
  createPlatformCampaign,
  parsePlatformCampaignCancellationInput,
} from "./lib/platform-campaign-management";
import { requirePlatformAdmin } from "./lib/server-auth";

export type PlatformCampaignActionState = Readonly<{
  status: "success" | "error" | "";
  message: string;
}>;

const initialState: PlatformCampaignActionState = { status: "", message: "" };

export async function createPlatformCampaignAction(
  _previousState: PlatformCampaignActionState = initialState,
  formData: FormData,
): Promise<PlatformCampaignActionState> {
  void _previousState;
  const parsed = parsePlatformCampaignInput({
    kind: formData.get("kind"),
    title: formData.get("title"),
    body: formData.get("body"),
    startsOn: formData.get("startsOn"),
    endsOn: formData.get("endsOn"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message:
        "Check the copy and choose a valid campaign window of up to 90 days.",
    };
  }

  const operatorIds = platformCampaignOperatorIds(process.env);
  const actor = await requirePlatformAdmin(
    "MANAGE_PLATFORM_CAMPAIGNS",
    operatorIds,
  );
  let outcome: Awaited<ReturnType<typeof createPlatformCampaign>>;
  try {
    outcome = await prisma.$transaction((transaction) =>
      createPlatformCampaign(
        transaction,
        actor.userId,
        randomUUID(),
        parsed.data,
      ),
    );
  } catch (error) {
    console.error("Platform campaign creation failed.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      status: "error",
      message: "The campaign could not be saved. Refresh and try again.",
    };
  }
  if (outcome === "denied") {
    return {
      status: "error",
      message: "Your operator access changed. Sign in again.",
    };
  }

  revalidatePath("/platform-admin/campaigns");
  return {
    status: "success",
    message:
      "Informational campaign created. It will appear during its active window.",
  };
}

export async function cancelPlatformCampaignAction(
  _previousState: PlatformCampaignActionState = initialState,
  formData: FormData,
): Promise<PlatformCampaignActionState> {
  void _previousState;
  const expectedVersion = z
    .string()
    .regex(/^[1-9]\d{0,8}$/)
    .transform(Number)
    .safeParse(formData.get("expectedVersion"));
  if (!expectedVersion.success) {
    return { status: "error", message: "Refresh this campaign and try again." };
  }
  const parsed = parsePlatformCampaignCancellationInput({
    campaignId: formData.get("campaignId"),
    expectedVersion: expectedVersion.data,
    confirmed: formData.get("confirmed") === "true",
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Confirm cancellation before continuing.",
    };
  }

  const operatorIds = platformCampaignOperatorIds(process.env);
  const actor = await requirePlatformAdmin(
    "MANAGE_PLATFORM_CAMPAIGNS",
    operatorIds,
  );
  let outcome: Awaited<ReturnType<typeof cancelPlatformCampaign>>;
  try {
    outcome = await prisma.$transaction((transaction) =>
      cancelPlatformCampaign(transaction, actor.userId, parsed.data),
    );
  } catch (error) {
    console.error("Platform campaign cancellation failed.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      status: "error",
      message: "Cancellation failed. Refresh and try again.",
    };
  }

  if (outcome === "denied") {
    return {
      status: "error",
      message: "Your operator access changed. Sign in again.",
    };
  }
  if (outcome === "not-found") {
    return {
      status: "error",
      message: "This campaign is no longer available.",
    };
  }
  if (outcome === "stale") {
    return {
      status: "error",
      message: "This campaign changed. Refresh before trying again.",
    };
  }

  revalidatePath("/platform-admin/campaigns");
  return { status: "success", message: "Campaign cancelled." };
}
