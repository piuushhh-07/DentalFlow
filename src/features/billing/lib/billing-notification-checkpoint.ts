import type { PrismaClient } from "@prisma/client";

import { scanBillingNotificationPage } from "./billing-notification-coordinator";

export async function runBillingNotificationScan(
  db: Pick<PrismaClient, "$transaction">,
  clock = () => new Date(),
) {
  return db.$transaction(
    async (tx) => {
      const [lock] = await tx.$queryRaw<Array<{ acquired: boolean }>>`
        SELECT pg_try_advisory_xact_lock(
          hashtextextended('dentalflow:billing-notification-scan:v1', 0)
        ) AS acquired
      `;
      if (!lock?.acquired) return { busy: true } as const;

      const checkpoint = await tx.billingNotificationScanCheckpoint.upsert({
        where: { id: 1 },
        create: { id: 1 },
        update: {},
      });
      const cursor = checkpoint.clinicId
        ? {
            clinicId: checkpoint.clinicId,
            membershipId: checkpoint.membershipId,
          }
        : null;
      const page = await scanBillingNotificationPage(tx, cursor, clock);
      await tx.billingNotificationScanCheckpoint.update({
        where: { id: 1 },
        data: {
          clinicId: page.nextCursor?.clinicId ?? null,
          membershipId: page.nextCursor?.membershipId ?? null,
          ...(page.complete ? { lastCompletedAt: clock() } : {}),
        },
      });
      return {
        busy: false,
        inserted: page.inserted,
        complete: page.complete,
      } as const;
    },
    { maxWait: 5_000, timeout: 30_000 },
  );
}
