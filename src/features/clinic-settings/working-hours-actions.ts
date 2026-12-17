"use server";

import { ClinicRole, Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireClinicRole } from "@/features/auth/lib/server-auth";
import { prisma } from "@/lib/db/prisma";

import { clinicWorkingHoursSchema } from "./lib/working-hours-validation";

export type { ClinicWorkingDay } from "./lib/working-hours-validation";

const schema = z.object({
  clinicId: z.string().uuid(),
  days: clinicWorkingHoursSchema,
});

export type ClinicWorkingHoursState = { error?: string; success?: string };

export async function saveClinicWorkingHours(
  _previousState: ClinicWorkingHoursState,
  formData: FormData,
): Promise<ClinicWorkingHoursState> {
  let rawDays: unknown;
  try {
    rawDays = JSON.parse(String(formData.get("days") ?? ""));
  } catch {
    return { error: "Working hours could not be read. Please try again." };
  }

  const parsed = schema.safeParse({
    clinicId: formData.get("clinicId"),
    days: rawDays,
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Check your working hours.",
    };
  }

  const membership = await requireClinicRole(parsed.data.clinicId, [
    ClinicRole.OWNER,
  ]);
  const clinic = await prisma.clinic.findUnique({
    where: { id: membership.clinicId },
    select: { publicBookingSlug: true },
  });
  if (!clinic) return { error: "Clinic not found." };

  try {
    await prisma.clinic.update({
      where: { id: membership.clinicId },
      data: { workingHours: parsed.data.days as Prisma.InputJsonValue },
    });
  } catch (error) {
    console.error("Clinic working hours update failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return { error: "We couldn't save working hours. Please try again." };
  }

  revalidatePath(`/clinic/${membership.clinicId}/settings/hours`);
  revalidatePath(`/clinic/${membership.clinicId}/setup`);
  revalidatePath(`/clinic/${membership.clinicId}`);
  revalidatePath(`/clinic/${membership.clinicId}/appointments`);
  revalidatePath(`/book/${clinic.publicBookingSlug}`);
  return { success: "Clinic working hours saved." };
}
