import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";

import { runBillingNotificationScan } from "@/features/billing/lib/billing-notification-checkpoint";
import { readBillingNotificationHealth } from "@/features/platform-admin/lib/billing-notification-health";

export async function exerciseBillingScanCheckpoint(
  db: PrismaClient,
  other: PrismaClient,
  clinicId: string,
) {
  const now = new Date();
  await db.billingNotificationScanCheckpoint.create({
    data: { id: 1, clinicId, membershipId: null },
  });
  try {
    const checkpointBefore = await readBillingNotificationHealth(other, now);
    assert.equal(checkpointBefore.lastCompletedAt, null);
    assert.ok(checkpointBefore.checkpointUpdatedAt);
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT pg_advisory_xact_lock(
          hashtextextended('dentalflow:billing-notification-scan:v1', 0)
        ) IS NULL
      `;
      assert.deepEqual(await runBillingNotificationScan(other, () => now), {
        busy: true,
      });
    });
    const result = await runBillingNotificationScan(db, () => now);
    assert.deepEqual(result, { busy: false, inserted: 0, complete: true });
    const saved =
      await other.billingNotificationScanCheckpoint.findUniqueOrThrow({
        where: { id: 1 },
      });
    assert.equal(saved.clinicId, null);
    assert.equal(saved.membershipId, null);
    assert.ok(saved.lastCompletedAt);
    assert.equal(+saved.lastCompletedAt, +now);
    const checkpointAfter = await readBillingNotificationHealth(other, now);
    assert.deepEqual(checkpointAfter.lastCompletedAt, saved.lastCompletedAt);
    assert.deepEqual(checkpointAfter.checkpointUpdatedAt, saved.updatedAt);
  } finally {
    await db.billingNotificationScanCheckpoint.deleteMany({ where: { id: 1 } });
  }
}
