"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/db/prisma";

import { requirePlatformAdmin } from "./lib/server-auth";
import {
  clinicAccessOperatorIds,
  clinicAccessTransitionInput,
  transitionClinicAccess,
} from "./lib/clinic-access";

export type ClinicAccessActionState = Readonly<{
  status: "success" | "error" | "";
  message: string;
}>;

const initialState: ClinicAccessActionState = { status: "", message: "" };

function parseFormInput(formData: FormData) {
  const expectedVersion = z
    .string()
    .regex(/^(0|[1-9]\d{0,8})$/)
    .transform(Number)
    .safeParse(formData.get("expectedVersion"));
  const wasSuspended = z
    .enum(["true", "false"])
    .safeParse(formData.get("wasSuspended"));
  const suspended = z
    .enum(["true", "false"])
    .safeParse(formData.get("suspended"));
  const confirmed = formData.get("confirmed") === "true";
  if (!expectedVersion.success || !wasSuspended.success || !suspended.success) {
    return null;
  }
  return clinicAccessTransitionInput.safeParse({
    clinicId: formData.get("clinicId"),
    expectedVersion: expectedVersion.data,
    wasSuspended: wasSuspended.data === "true",
    suspended: suspended.data === "true",
    reason: formData.get("reason"),
    confirmed,
  });
}

export async function changeClinicAccess(
  _previousState: ClinicAccessActionState = initialState,
  formData: FormData,
): Promise<ClinicAccessActionState> {
  void _previousState;
  const parsed = parseFormInput(formData);
  if (!parsed || !parsed.success) {
    return {
      status: "error",
      message: "Confirm the change and choose a valid reason.",
    };
  }

  const operatorIds = clinicAccessOperatorIds(process.env);
  const actor = await requirePlatformAdmin("MANAGE_CLINIC_ACCESS", operatorIds);

  let outcome: Awaited<ReturnType<typeof transitionClinicAccess>>;
  try {
    outcome = await prisma.$transaction((transaction) =>
      transitionClinicAccess(transaction, actor.userId, parsed.data),
    );
  } catch (error) {
    console.error("Clinic access transition failed.", {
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
      message: "Your clinic access permission has changed. Sign in again.",
    };
  }
  if (outcome === "not-found") {
    return { status: "error", message: "This clinic is no longer available." };
  }
  if (outcome === "stale") {
    return {
      status: "error",
      message: "This clinic changed. Refresh the directory before retrying.",
    };
  }

  revalidatePath("/platform-admin/clinics");
  return {
    status: "success",
    message: parsed.data.suspended
      ? "Clinic access suspended. Records and subscription were preserved."
      : "Clinic access reactivated.",
  };
}
