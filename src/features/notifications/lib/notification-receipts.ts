import { Prisma } from "@prisma/client";
import { z } from "zod";

import { readNotificationCentre } from "./notification-centre";

type Identity = Parameters<typeof readNotificationCentre>[1];
type Options = Parameters<typeof readNotificationCentre>[2];
type Event = Awaited<
  ReturnType<typeof readNotificationCentre>
>["events"][number];

export const receiptSelection = z.union([
  z.literal("all"),
  z
    .string()
    .regex(
      /^(payment|support|support-reply):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    ),
]);

export function notificationReceiptsEnabled(
  env: Record<string, string | undefined>,
) {
  return env.DENTALFLOW_NOTIFICATION_RECEIPTS_ENABLED === "true";
}

export async function readNotificationReceipts(
  db: Pick<Prisma.TransactionClient, "notificationReadReceipt">,
  identity: Identity,
  events: readonly Event[],
) {
  try {
    const rows = await db.notificationReadReceipt.findMany({
      where: {
        clinicId: identity.clinicId,
        userId: identity.userId,
        member: { active: true, revokedAt: null },
        eventKey: { in: events.map((event) => event.key) },
      },
      select: { eventKey: true },
    });
    return new Set(rows.map((row) => row.eventKey));
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2021"
    ) {
      return null;
    }
    throw error;
  }
}

export async function markNotificationReceipts(
  tx: Prisma.TransactionClient,
  identity: Identity,
  selection: string,
  options: Options,
) {
  const parsed = receiptSelection.safeParse(selection);
  if (!parsed.success) return "invalid" as const;

  const members = await tx.$queryRaw<Array<{ role: string }>>`
    SELECT role::text AS role FROM public.clinic_memberships
    WHERE "clinicId" = ${identity.clinicId}::uuid
      AND "userId" = ${identity.userId}::uuid
      AND active = true AND "revokedAt" IS NULL
    FOR UPDATE
  `;
  if (members.length !== 1 || members[0].role !== identity.role) {
    return "denied" as const;
  }

  // Recompute the authorized bounded feed; never accept arbitrary event IDs.
  const { events } = await readNotificationCentre(tx, identity, options);
  const selected = events.filter(
    (event) => parsed.data === "all" || event.key === parsed.data,
  );
  if (selected.length === 0) return "empty" as const;
  await tx.notificationReadReceipt.createMany({
    data: selected.map((event) => ({
      clinicId: identity.clinicId,
      userId: identity.userId,
      eventKey: event.key,
    })),
    skipDuplicates: true,
  });
  return "read" as const;
}
