import { notFound } from "next/navigation";
import { z } from "zod";

import { ClinicAccessDeniedError } from "@/features/auth/lib/authorization";
import { requireClinicRole } from "@/features/auth/lib/server-auth";
import { getSubscriptionPaymentRecord } from "@/features/billing/lib/subscription-payment-repository";
import { subscriptionPaymentRecord } from "@/features/billing/lib/subscription-payment-record";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clinicId: string; paymentId: string }> },
) {
  const input = z
    .object({ clinicId: z.string().uuid(), paymentId: z.string().uuid() })
    .safeParse(await params);
  if (!input.success) notFound();
  let membership;
  try {
    membership = await requireClinicRole(input.data.clinicId, ["OWNER"], {
      allowUnpaid: true,
    });
  } catch (error) {
    if (error instanceof ClinicAccessDeniedError) notFound();
    throw error;
  }
  const payment = await getSubscriptionPaymentRecord(
    membership.clinicId,
    input.data.paymentId,
  );
  if (!payment) notFound();
  let record: string;
  try {
    record = subscriptionPaymentRecord(payment);
  } catch {
    notFound();
  }
  return new Response(record, {
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      "Content-Disposition": `attachment; filename="dentalflow-payment-${input.data.paymentId}.txt"`,
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
