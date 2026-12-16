import type { Prisma } from "@prisma/client";

type AppointmentIdentity = {
  id: string;
  clinicId: string;
  patientId: string;
};

type CancellationInput = {
  email: string;
  appointmentId: string;
  reason: string;
  now: Date;
};

export async function createAuthorizedCancellation(
  input: CancellationInput,
  findAppointment: (
    where: Prisma.AppointmentWhereInput,
  ) => Promise<AppointmentIdentity | null>,
  isClinicSuspended: (clinicId: string) => Promise<boolean>,
  createRequest: (
    data: Prisma.PatientAppointmentCancellationRequestUncheckedCreateInput,
  ) => Promise<unknown>,
): Promise<boolean> {
  const appointment = await findAppointment({
    id: input.appointmentId,
    scheduledAt: { gt: input.now },
    status: { in: ["SCHEDULED", "CONFIRMED"] },
    patient: {
      normalizedEmail: input.email,
      portalAccessEnabled: true,
      portalAccessEnabledAt: { not: null },
      archivedAt: null,
    },
  });

  if (!appointment) return false;
  if (await isClinicSuspended(appointment.clinicId)) return false;

  await createRequest({
    clinicId: appointment.clinicId,
    patientId: appointment.patientId,
    appointmentId: appointment.id,
    reason: input.reason || null,
  });
  return true;
}
