import type { Prisma } from "@prisma/client";

export async function readSupportReplyNotifications(
  db: Pick<Prisma.TransactionClient, "supportTicketReply">,
  identity: { clinicId: string; userId: string },
  since: Date,
  now: Date,
) {
  const { clinicId, userId } = identity;
  const replies = await db.supportTicketReply.findMany({
    where: {
      clinicId,
      senderRole: "OPERATOR",
      createdAt: { gte: since, lte: now },
      ticket: {
        clinicId,
        requesterUserId: userId,
        requester: { active: true, revokedAt: null },
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 20,
    select: { id: true, ticketId: true, createdAt: true },
  });
  return replies.map((reply) => ({
    key: "support-reply:" + reply.id,
    title: "DentalFlow support replied",
    detail: "Open your ticket conversation. Reference: " + reply.ticketId,
    section: "support" as const,
    ticketId: reply.ticketId,
    createdAt: reply.createdAt,
  }));
}
