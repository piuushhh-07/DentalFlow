import { NextResponse } from "next/server";

import { prisma } from "@/lib/db/prisma";
import { requirePlatformAdmin } from "@/features/platform-admin/lib/server-auth";
import { csvCell } from "@/features/platform-admin/lib/csv-export";
import {
  clinicDirectoryExportFilters,
  readClinicDirectoryExport,
} from "@/features/platform-admin/lib/clinic-directory";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (process.env.DENTALFLOW_PLATFORM_CLINIC_DIRECTORY_ENABLED !== "true") {
    return NextResponse.json({ error: "Export unavailable" }, { status: 404 });
  }

  try {
    await requirePlatformAdmin("EXPORT_CLINIC_DIRECTORY");
  } catch {
    return NextResponse.json(
      { error: "Operator access denied" },
      { status: 403 },
    );
  }

  const filters = clinicDirectoryExportFilters(
    new URL(request.url).searchParams,
  );
  if (!filters) {
    return NextResponse.json(
      { error: "Invalid export filters." },
      { status: 400 },
    );
  }

  const clinics = await readClinicDirectoryExport(prisma, filters);
  if (clinics.length > 1000) {
    return NextResponse.json(
      { error: "Export exceeds the 1,000-clinic limit." },
      { status: 413 },
    );
  }
  const rows = [
    [
      "clinicId",
      "clinicName",
      "clinicStatus",
      "subscriptionStatus",
      "planCode",
    ],
    ...clinics.map((clinic) => [
      clinic.id,
      clinic.name,
      clinic.suspended ? "SUSPENDED" : "ACTIVE",
      clinic.status,
      clinic.planCode,
    ]),
  ];
  const body = rows
    .map((row) => row.map((value) => csvCell(String(value))).join(","))
    .join("\r\n");

  return new NextResponse(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition":
        'attachment; filename="dentalflow-clinic-directory.csv"',
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
