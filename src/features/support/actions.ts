"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { requireClinicMembership } from "@/features/auth/lib/server-auth";
import {
  createSupportTicket,
  supportTicketsEnabled,
} from "@/features/support/lib/ticket-repository";
import { supportTicketInput } from "@/features/support/lib/ticket-validation";
import { matchesSupportReply } from "@/features/support/lib/reply-idempotency";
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

export async function submitSupportTicketReply(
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

  const parsed = z
    .object({
      ticketId: z.string().uuid(),
      body: z.string().trim().min(1).max(4000),
      idempotencyKey: z.string().uuid(),
    })
    .safeParse({
      ticketId: formData.get("ticketId"),
      body: formData.get("body"),
      idempotencyKey: formData.get("idempotencyKey"),
    });
  if (!parsed.success) redirect(base + "?result=invalid");

  let result: string;
  try {
    result = await prisma.$transaction(async (tx) => {
      const member = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM public.clinic_memberships
        WHERE "clinicId" = ${membership.clinicId}::uuid
          AND "userId" = ${membership.userId}::uuid
          AND active = true AND "revokedAt" IS NULL
        FOR UPDATE
      `;
      if (member.length !== 1) return "denied";
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM public.support_tickets
        WHERE "id" = ${parsed.data.ticketId}::uuid
          AND "clinicId" = ${membership.clinicId}::uuid
          AND "requesterUserId" = ${membership.userId}::uuid
        FOR UPDATE
      `;
      if (locked.length !== 1) return "denied";
      const ticket = await tx.supportTicket.findUnique({
        where: { id: parsed.data.ticketId },
        select: { id: true, clinicId: true, status: true },
      });
      if (
        !ticket ||
        ticket.clinicId !== membership.clinicId ||
        ticket.status === "CLOSED"
      ) {
        return "denied";
      }
      const duplicate = await tx.supportTicketReply.findUnique({
        where: {
          ticketId_idempotencyKey: {
            ticketId: ticket.id,
            idempotencyKey: parsed.data.idempotencyKey,
          },
        },
        select: { actorUserId: true, senderRole: true, body: true },
      });
      if (duplicate) {
        return matchesSupportReply(duplicate, {
          actorUserId: membership.userId,
          senderRole: "CUSTOMER",
          body: parsed.data.body,
        })
          ? "reply-added"
          : "invalid";
      }
      await tx.supportTicketReply.create({
        data: {
          ticketId: ticket.id,
          clinicId: membership.clinicId,
          actorUserId: membership.userId,
          senderRole: "CUSTOMER",
          idempotencyKey: parsed.data.idempotencyKey,
          body: parsed.data.body,
        },
      });
      return "reply-added";
    });
  } catch {
    result = "unavailable";
  }
  redirect(base + "?result=" + result);
}
