import { NextResponse } from "next/server";

import { prisma } from "@/lib/db/prisma";
import { requirePlatformAdmin } from "@/features/platform-admin/lib/server-auth";
import { csvCell } from "@/features/platform-admin/lib/csv-export";

export const dynamic = "force-dynamic";

export async function GET() {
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

  const clinics = await prisma.clinic.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: 1001,
    select: {
      id: true,
      name: true,
      accessTransitions: {
        orderBy: [{ version: "desc" }, { id: "desc" }],
        take: 1,
        select: { toSuspended: true },
      },
      billingSubscriptions: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { status: true, planVersion: { select: { code: true } } },
      },
    },
  });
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
      clinic.accessTransitions[0]?.toSuspended ? "SUSPENDED" : "ACTIVE",
      clinic.billingSubscriptions[0]?.status ?? "NO_SUBSCRIPTION",
      clinic.billingSubscriptions[0]?.planVersion.code ?? "",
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
