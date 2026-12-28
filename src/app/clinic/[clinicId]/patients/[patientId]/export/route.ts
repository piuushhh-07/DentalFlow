import { ClinicRole, Prisma } from "@prisma/client";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ clinicId: string; patientId: string }> },
) {
  const resolvedParams = await params;
  const clinicId = z.string().uuid().safeParse(resolvedParams.clinicId);
  const patientId = z.string().uuid().safeParse(resolvedParams.patientId);
  if (!clinicId.success || !patientId.success) {
    return NextResponse.json(
      { error: "Patient record not found." },
      { status: 404 },
    );
  }

  const [
    { ClinicAccessDeniedError, ClinicRoleDeniedError },
    { requireClinicRole },
    { exportClinicPatientData },
    { canReadPatientArchive },
    { prisma },
  ] = await Promise.all([
    import("@/features/auth/lib/authorization"),
    import("@/features/auth/lib/server-auth"),
    import("@/features/patients/lib/patient-export-repository"),
    import("@/features/billing/lib/record-portability"),
    import("@/lib/db/prisma"),
  ]);

  try {
    const membership = await requireClinicRole(
      clinicId.data,
      [ClinicRole.OWNER],
      { allowUnpaid: true },
    );
    if (!(await canReadPatientArchive(prisma, membership)))
      return NextResponse.json(
        { error: "Record access unavailable." },
        { status: 403 },
      );
    const exported = await exportClinicPatientData(
      membership.clinicId,
      patientId.data,
      membership.userId,
    );
    if (!exported) {
      return NextResponse.json(
        { error: "Patient record not found." },
        { status: 404 },
      );
    }

    return new Response(JSON.stringify(exported, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="dentalflow-patient-${patientId.data}-export.json"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof ClinicAccessDeniedError) {
      return NextResponse.json(
        { error: "Patient record not found." },
        { status: 404 },
      );
    }
    if (error instanceof ClinicRoleDeniedError) {
      return NextResponse.json(
        { error: "Owner access is required." },
        { status: 403 },
      );
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("Patient data export failed.", { code: error.code });
    } else {
      console.error("Patient data export failed.", {
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
    }
    return NextResponse.json(
      { error: "The patient export could not be completed." },
      { status: 500 },
    );
  }
}
