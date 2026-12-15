"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/db/prisma";

import {
  clinicFeatureFlagOperatorIds,
  parseClinicFeatureFlagTransitionInput,
  transitionClinicFeatureFlag,
} from "./lib/clinic-feature-flags";
import { requirePlatformAdmin } from "./lib/server-auth";

export type ClinicFeatureFlagActionState = Readonly<{
  status: "success" | "error" | "";
  message: string;
}>;

const initialState: ClinicFeatureFlagActionState = { status: "", message: "" };

function parseFormInput(formData: FormData) {
  const expectedVersion = z
    .string()
    .regex(/^(0|[1-9]\d{0,8})$/)
    .transform(Number)
    .safeParse(formData.get("expectedVersion"));
  const wasEnabled = z
    .enum(["true", "false"])
    .safeParse(formData.get("wasEnabled"));
  const enabled = z.enum(["true", "false"]).safeParse(formData.get("enabled"));
  if (!expectedVersion.success || !wasEnabled.success || !enabled.success) {
    return { success: false as const };
  }
  return parseClinicFeatureFlagTransitionInput({
    clinicId: formData.get("clinicId"),
    flagKey: formData.get("flagKey"),
    expectedVersion: expectedVersion.data,
    wasEnabled: wasEnabled.data === "true",
    enabled: enabled.data === "true",
    expiresOn: formData.get("expiresOn"),
    reason: formData.get("reason"),
    confirmed: formData.get("confirmed") === "true",
  });
}

export async function changeClinicFeatureFlag(
  _previousState: ClinicFeatureFlagActionState = initialState,
  formData: FormData,
): Promise<ClinicFeatureFlagActionState> {
  void _previousState;
  const parsed = parseFormInput(formData);
  if (!parsed.success) {
    return {
      status: "error",
      message: "Confirm the change and provide a valid expiry and reason.",
    };
  }

  const operatorIds = clinicFeatureFlagOperatorIds(process.env);
  const actor = await requirePlatformAdmin("MANAGE_FEATURE_FLAGS", operatorIds);

  let outcome: Awaited<ReturnType<typeof transitionClinicFeatureFlag>>;
  try {
    outcome = await prisma.$transaction((transaction) =>
      transitionClinicFeatureFlag(transaction, actor.userId, parsed.data),
    );
  } catch (error) {
    console.error("Clinic feature flag transition failed.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      status: "error",
      message: "The change could not be completed. Refresh and try again.",
    };
  }

  if (outcome === "denied") {
    return {
      status: "error",
      message: "Your operator access changed. Sign in again.",
    };
  }
  if (outcome === "not-found") {
    return { status: "error", message: "This clinic is no longer available." };
  }
  if (outcome === "stale") {
    return {
      status: "error",
      message: "This flag changed. Refresh the directory before retrying.",
    };
  }

  revalidatePath("/platform-admin/clinics");
  return {
    status: "success",
    message: parsed.data.enabled
      ? "Feature flag enabled with a time limit."
      : "Feature flag disabled.",
  };
}
