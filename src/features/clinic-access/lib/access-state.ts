import type { Prisma, PrismaClient } from "@prisma/client";

type AccessStateReader = Pick<PrismaClient, "clinicAccessTransition">;
type SuspendedClinicReader = Pick<PrismaClient, "$queryRaw">;

export class ClinicAccessSuspendedError extends Error {
  constructor() {
    super("Clinic workspace access is unavailable.");
    this.name = "ClinicAccessSuspendedError";
  }
}

export async function readClinicAccessState(
  db:
    | AccessStateReader
    | Pick<Prisma.TransactionClient, "clinicAccessTransition">,
  clinicId: string,
) {
  const latest = await db.clinicAccessTransition.findFirst({
    where: { clinicId },
    orderBy: { version: "desc" },
    select: {
      version: true,
      toSuspended: true,
      reason: true,
      createdAt: true,
    },
  });

  return {
    suspended: latest?.toSuspended ?? false,
    version: latest?.version ?? 0,
    reason: latest?.reason ?? null,
    changedAt: latest?.createdAt ?? null,
  };
}

export async function isClinicSuspended(
  db:
    | AccessStateReader
    | Pick<Prisma.TransactionClient, "clinicAccessTransition">,
  clinicId: string,
) {
  return (await readClinicAccessState(db, clinicId)).suspended;
}

export async function listSuspendedClinicIds(db: SuspendedClinicReader) {
  const rows = await db.$queryRaw<Array<{ clinicId: string }>>`
    SELECT latest."clinicId"
    FROM (
      SELECT DISTINCT ON ("clinicId") "clinicId", "toSuspended"
      FROM public.clinic_access_transitions
      ORDER BY "clinicId", version DESC
    ) latest
    WHERE latest."toSuspended" = true
  `;
  return rows.map(({ clinicId }) => clinicId);
}
