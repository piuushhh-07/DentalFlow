import type { Prisma, SupportTicketStatus } from "@prisma/client";
import { z } from "zod";

const status = z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]);

export const supportTransitionInput = z
  .object({
    ticketId: z.string().uuid(),
    fromStatus: status,
    toStatus: status,
  })
  .strict();

export function nextSupportStatus(
  current: SupportTicketStatus,
): SupportTicketStatus | null {
  switch (current) {
    case "OPEN":
      return "IN_PROGRESS";
    case "IN_PROGRESS":
      return "RESOLVED";
    case "RESOLVED":
      return "CLOSED";
    default:
      return null;
  }
}

export async function transitionSupportTicket(
  tx: Prisma.TransactionClient,
  actorUserId: string,
  input: z.infer<typeof supportTransitionInput>,
) {
  const parsed = supportTransitionInput.parse(input);
  if (nextSupportStatus(parsed.fromStatus) !== parsed.toStatus) {
    return "invalid" as const;
  }

  // Recheck and lock the durable grant until the transaction commits.
  const grants = await tx.$queryRaw<Array<{ userId: string }>>`
    SELECT "userId" FROM public.platform_operator_grants
    WHERE "userId" = ${actorUserId}::uuid
      AND role = 'SUPPORT_AGENT' AND "revokedAt" IS NULL
    FOR UPDATE
  `;
  if (grants.length !== 1) return "denied" as const;

  const locked = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM public.support_tickets
    WHERE "id" = ${parsed.ticketId}::uuid
    FOR UPDATE
  `;
  if (locked.length !== 1) return "stale" as const;

  const updated = await tx.supportTicket.updateMany({
    where: { id: parsed.ticketId, status: parsed.fromStatus },
    data: { status: parsed.toStatus },
  });
  if (updated.count !== 1) return "stale" as const;

  await tx.supportTicketTransition.create({
    data: {
      ...parsed,
      actorUserId,
    },
  });
  return "updated" as const;
}
