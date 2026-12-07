import { NextResponse, type NextRequest } from "next/server";

import { billingScanAccess } from "@/features/billing/lib/billing-scan-access";

export const runtime = "nodejs";
export const maxDuration = 60;

const headers = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest) {
  const access = billingScanAccess(
    request.headers.get("authorization"),
    process.env,
  );
  if (access !== 200) {
    return NextResponse.json(
      { error: access === 401 ? "Unauthorized." : "Billing scan disabled." },
      { status: access, headers },
    );
  }
  try {
    const { runBillingNotificationScan } =
      await import("@/features/billing/lib/billing-notification-checkpoint");
    const { prisma } = await import("@/lib/db/prisma");
    const result = await runBillingNotificationScan(prisma);
    return NextResponse.json(result, {
      status: result.busy ? 409 : 200,
      headers,
    });
  } catch {
    console.error("Billing notification scan failed.");
    return NextResponse.json(
      { error: "Billing notification scan failed." },
      { status: 500, headers },
    );
  }
}
