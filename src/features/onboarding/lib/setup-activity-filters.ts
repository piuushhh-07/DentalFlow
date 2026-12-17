import type { Prisma } from "@prisma/client";

// Count actionable activity, not archived patients or cancelled visits.
export function setupActivityFilters(clinicId: string) {
  return {
    patient: {
      clinicId,
      archivedAt: null,
    } satisfies Prisma.PatientWhereInput,
    appointment: {
      clinicId,
      patient: { clinicId, archivedAt: null },
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
    } satisfies Prisma.AppointmentWhereInput,
  };
}
