"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { requireClinicMembership } from "@/features/auth/lib/server-auth";
import {
  createSupportTicket,
  supportTicketsEnabled,
} from "@/features/support/lib/ticket-repository";
import { supportTicketInput } from "@/features/support/lib/ticket-validation";
import { prisma } from "@/lib/db/prisma";

export async function submitSupportTicket(
  requestedClinicId: string,
  formData: FormData,
): Promise<void> {
  const clinicId = z.string().uuid().parse(requestedClinicId);
  const membership = await requireClinicMembership(clinicId, {
    allowUnpaid: true,
    allowSuspended: true,
  });
  const base = `/clinic/${membership.clinicId}/support`;
  if (!supportTicketsEnabled(process.env)) redirect(base);

  const input = supportTicketInput.safeParse({
    category: formData.get("category"),
    priority: formData.get("priority"),
  });
  if (!input.success) redirect(base + "?result=invalid");

  let result: string;
  try {
    result = await prisma.$transaction(
      (tx) => createSupportTicket(tx, membership, input.data),
      { isolationLevel: "ReadCommitted" },
    );
  } catch {
    result = "unavailable";
  }
  redirect(base + "?result=" + result);
}
