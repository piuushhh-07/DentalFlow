import "server-only";

import { prisma } from "@/lib/db/prisma";
import { hasConfiguredWorkingHours } from "@/features/clinic-settings/lib/working-hours-validation";

// The guide needs existence only. Avoid counting a clinic's full history
// or loading patient identifiers and appointment details.
export async function readSetupActivity(clinicId: string) {
  const [patient, appointment, staff, clinic] = await Promise.all([
    prisma.patient.findFirst({
      where: { clinicId },
      select: { clinicId: true },
    }),
    prisma.appointment.findFirst({
      where: { clinicId },
      select: { clinicId: true },
    }),
    prisma.clinicMembership.count({
      where: { clinicId, role: "STAFF", active: true, revokedAt: null },
    }),
    prisma.clinic.findUnique({
      where: { id: clinicId },
      select: { workingHours: true },
    }),
  ]);
  return {
    hasPatient: Boolean(patient),
    hasAppointment: Boolean(appointment),
    hasWorkingHours: hasConfiguredWorkingHours(clinic?.workingHours),
    staff,
  };
}
