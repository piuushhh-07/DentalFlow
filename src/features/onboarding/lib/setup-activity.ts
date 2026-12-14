import "server-only";

import { prisma } from "@/lib/db/prisma";

// The guide needs existence only. Avoid counting a clinic's full history
// or loading patient identifiers and appointment details.
export async function readSetupActivity(clinicId: string) {
  const [patient, appointment, staff] = await Promise.all([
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
  ]);
  return {
    hasPatient: Boolean(patient),
    hasAppointment: Boolean(appointment),
    staff,
  };
}
