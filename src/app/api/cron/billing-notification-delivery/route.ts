import { NextResponse, type NextRequest } from "next/server";

import { billingDeliveryAccess } from "@/features/billing/lib/billing-scan-access";

export const runtime = "nodejs";
export const maxDuration = 60;

const headers = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest) {
  const access = billingDeliveryAccess(
    request.headers.get("authorization"),
    process.env,
  );
  if (access !== 200) {
    const error =
      access === 401 ? "Unauthorized." : "Billing delivery disabled.";
    return NextResponse.json({ error }, { status: access, headers });
  }
  try {
    const { createBillingEmailTransport } =
      await import("@/features/billing/lib/billing-email-transport");
    const send = createBillingEmailTransport(process.env);
    const { prepareBillingDelivery } =
      await import("@/features/billing/lib/prepare-billing-delivery");
    const { processBillingNotificationBatch } =
      await import("@/features/billing/lib/billing-notification-coordinator");
    const { prisma } = await import("@/lib/db/prisma");
    const result = await processBillingNotificationBatch(prisma, {
      prepare: prepareBillingDelivery,
      send,
    });
    return NextResponse.json(result, { headers });
  } catch {
    console.error("Billing notification delivery failed.");
    return NextResponse.json(
      { error: "Billing notification delivery failed." },
      { status: 500, headers },
    );
  }
}
