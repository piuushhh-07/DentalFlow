import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

import {
  claimBillingDelivery,
  expireBillingDeliveryClaim,
  finishBillingDelivery,
} from "@/features/billing/lib/billing-delivery-state";

export async function exerciseBillingDelivery(
  db: PrismaClient,
  clinicId: string,
  userId: string,
  otherClinicId: string,
) {
  const subscription = await db.clinicSubscription.findFirstOrThrow({
    where: { clinicId },
    select: { id: true },
  });
  const now = new Date();
  const delivery = await db.billingNotificationDelivery.create({
    data: {
      clinicId,
      subscriptionId: subscription.id,
      recipientUserId: userId,
      intentKey: "fixture:" + randomUUID(),
      nextAttemptAt: now,
    },
  });
  const scope = { id: delivery.id, clinicId };
  try {
    assert.equal(
      await claimBillingDelivery(
        db,
        { ...scope, clinicId: otherClinicId },
        now,
      ),
      null,
    );
    const results = await Promise.all([
      claimBillingDelivery(db, scope, now),
      claimBillingDelivery(db, scope, now),
    ]);
    const claims = results.filter((claim) => claim !== null);
    assert.equal(claims.length, 1);
    const first = claims[0];
    assert.equal(first.attemptCount, 1);
    assert.equal(
      await finishBillingDelivery(
        db,
        first,
        { kind: "retryable-rejection" },
        now,
      ),
      true,
    );
    assert.equal(await claimBillingDelivery(db, scope, now), null);
    const later = new Date(+now + 60_000);
    const second = await claimBillingDelivery(db, scope, later);
    assert.ok(second);
    assert.equal(second.attemptCount, 2);
    assert.equal(
      await finishBillingDelivery(db, first, { kind: "skip" }, later),
      false,
    );
    const expired = new Date(+later + 300_000);
    assert.equal(await expireBillingDeliveryClaim(db, scope, expired), true);
    assert.equal(await claimBillingDelivery(db, scope, expired), null);
    assert.equal(
      await finishBillingDelivery(db, second, { kind: "skip" }, expired),
      false,
    );
    const final = await db.billingNotificationDelivery.findUniqueOrThrow({
      where: { id: scope.id },
    });
    assert.equal(final.status, "UNCERTAIN");
    assert.equal(final.processingToken, null);
  } finally {
    await db.billingNotificationDelivery.deleteMany({ where: scope });
  }
}
