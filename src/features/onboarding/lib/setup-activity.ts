import "server-only";

import { prisma } from "@/lib/db/prisma";
import { hasConfiguredWorkingHours } from "@/features/clinic-settings/lib/working-hours-validation";
import { setupActivityFilters } from "./setup-activity-filters";

// The guide needs existence only. Avoid counting a clinic's full history
// or loading patient identifiers and appointment details.
export async function readSetupActivity(clinicId: string) {
  const filters = setupActivityFilters(clinicId);
  const [patient, appointment, staff, clinic] = await Promise.all([
    prisma.patient.findFirst({
      where: filters.patient,
      select: { clinicId: true },
    }),
    prisma.appointment.findFirst({
      where: filters.appointment,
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
