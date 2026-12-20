"use server";

import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { prisma } from "@/lib/db/prisma";
import { matchesSupportReply } from "@/features/support/lib/reply-idempotency";

import { requirePlatformAdmin } from "./lib/server-auth";
import {
  supportOperatorIds,
  supportTicketResultHref,
} from "./lib/support-queue";
import {
  supportTransitionInput,
  transitionSupportTicket,
} from "./lib/support-transition";

export async function updateSupportTicketStatus(formData: FormData) {
  const allowed = supportOperatorIds(process.env);
  if (
    process.env.DENTALFLOW_PLATFORM_SUPPORT_WRITES_ENABLED !== "true" ||
    !allowed.length
  ) {
    notFound();
  }
  const actor = await requirePlatformAdmin("UPDATE_SUPPORT_TICKET", allowed);
  const parsed = supportTransitionInput.safeParse({
    ticketId: formData.get("ticketId"),
    fromStatus: formData.get("fromStatus"),
    toStatus: formData.get("toStatus"),
  });
  if (!parsed.success) redirect(supportTicketResultHref("", "invalid"));

  let result: string;
  try {
    result = await prisma.$transaction((tx) =>
      transitionSupportTicket(tx, actor.userId, parsed.data),
    );
  } catch {
    result = "unavailable";
  }
  redirect(supportTicketResultHref(parsed.data.ticketId, result));
}

export async function addSupportTicketReply(formData: FormData) {
  const allowed = supportOperatorIds(process.env);
  if (
    process.env.DENTALFLOW_PLATFORM_SUPPORT_WRITES_ENABLED !== "true" ||
    !allowed.length
  ) {
    notFound();
  }
  const actor = await requirePlatformAdmin("UPDATE_SUPPORT_TICKET", allowed);
  const parsed = z
    .object({
      ticketId: z.string().uuid(),
      body: z.string().trim().min(1).max(4000),
      idempotencyKey: z.string().uuid(),
    })
    .strict()
    .safeParse({
      ticketId: formData.get("ticketId"),
      body: formData.get("body"),
      idempotencyKey: formData.get("idempotencyKey"),
    });
  if (!parsed.success) redirect(supportTicketResultHref("", "invalid"));

  let result: string;
  try {
    result = await prisma.$transaction(async (tx) => {
      const grants = await tx.$queryRaw<Array<{ userId: string }>>`
        SELECT "userId" FROM public.platform_operator_grants
        WHERE "userId" = ${actor.userId}::uuid
          AND role = 'SUPPORT_AGENT' AND "revokedAt" IS NULL
        FOR UPDATE
      `;
      if (grants.length !== 1) return "denied";
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM public.support_tickets
        WHERE "id" = ${parsed.data.ticketId}::uuid
        FOR UPDATE
      `;
      if (locked.length !== 1) return "stale";
      const ticket = await tx.supportTicket.findUnique({
        where: { id: parsed.data.ticketId },
        select: { id: true, clinicId: true, status: true },
      });
      if (!ticket || ticket.status === "CLOSED") return "stale";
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
          actorUserId: actor.userId,
          senderRole: "OPERATOR",
          body: parsed.data.body,
        })
          ? "reply-added"
          : "invalid";
      }
      await tx.supportTicketReply.create({
        data: {
          ticketId: ticket.id,
          clinicId: ticket.clinicId,
          actorUserId: actor.userId,
          senderRole: "OPERATOR",
          idempotencyKey: parsed.data.idempotencyKey,
          body: parsed.data.body,
        },
      });
      return "reply-added";
    });
  } catch {
    result = "unavailable";
  }
  redirect(supportTicketResultHref(parsed.data.ticketId, result));
}
