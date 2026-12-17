import { Prisma } from "@prisma/client";

import {
  supportTicketInput,
  type SupportTicketInput,
} from "./ticket-validation";

export function supportTicketsEnabled(env: Record<string, string | undefined>) {
  return env.DENTALFLOW_SUPPORT_TICKETS_ENABLED === "true";
}

type TicketIdentity = Readonly<{ clinicId: string; userId: string }>;

export async function createSupportTicket(
  tx: Prisma.TransactionClient,
  identity: TicketIdentity,
  input: SupportTicketInput,
) {
  const parsed = supportTicketInput.parse(input);
  const { clinicId, userId } = identity;
  // Serialize intake for the clinic, including quota and duplicate checks.
  await tx.$queryRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${"support-ticket:" + clinicId}, 0)) IS NULL
  `;
  const member = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM public.clinic_memberships
    WHERE "clinicId" = ${clinicId}::uuid AND "userId" = ${userId}::uuid
      AND active = true AND "revokedAt" IS NULL
    FOR UPDATE
  `;
  if (member.length !== 1) return "denied" as const;

  const duplicate = await tx.supportTicket.findFirst({
    where: {
      clinicId,
      requesterUserId: userId,
      category: parsed.category,
      status: { in: ["OPEN", "IN_PROGRESS"] },
    },
    select: { id: true },
  });
  if (duplicate) return "existing" as const;

  const recent = await tx.supportTicket.count({
    where: {
      clinicId,
      createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    },
  });
  if (recent >= 20) return "limited" as const;

  await tx.supportTicket.create({
    data: {
      clinicId,
      requesterUserId: userId,
      ...parsed,
    },
  });
  return "created" as const;
}

export async function listOwnSupportTickets(
  db: Pick<Prisma.TransactionClient, "supportTicket">,
  identity: TicketIdentity,
) {
  return db.supportTicket.findMany({
    where: {
      clinicId: identity.clinicId,
      requesterUserId: identity.userId,
      requester: { active: true, revokedAt: null },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 50,
    select: {
      id: true,
      category: true,
      priority: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      transitions: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: 3,
        select: { fromStatus: true, toStatus: true, createdAt: true },
      },
      replies: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 51,
        select: {
          id: true,
          senderRole: true,
          body: true,
          createdAt: true,
        },
      },
    },
  });
}
