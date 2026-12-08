import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

import { enqueueClinicBillingNotifications } from "@/features/billing/lib/billing-notification-queue";
import { claimBillingDelivery } from "@/features/billing/lib/billing-delivery-state";
import { resolveBillingDelivery } from "@/features/billing/lib/billing-delivery-recipient";
import { processBillingNotificationBatch } from "@/features/billing/lib/billing-notification-coordinator";
import { getBillingNotificationHistory } from "@/features/billing/lib/billing-notification-history";

export async function exerciseBillingQueue(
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
  const payment = await db.billingPayment.create({
    data: {
      clinicId,
      subscriptionId: subscription.id,
      providerPaymentId: "pay_" + randomUUID(),
      status: "SUCCEEDED",
      amountMinor: 100,
      currency: "INR",
      paidAt: now,
    },
  });
  const where = {
    clinicId,
    subscriptionId: subscription.id,
    intentKey: { endsWith: payment.id },
  };
  try {
    const results = await Promise.all([
      enqueueClinicBillingNotifications(db, clinicId, now),
      enqueueClinicBillingNotifications(db, clinicId, now),
    ]);
    assert.equal(
      results.reduce((sum, result) => sum + result.inserted, 0),
      1,
    );
    const delivery = await db.billingNotificationDelivery.findFirstOrThrow({
      where,
    });
    assert.equal(delivery.recipientUserId, userId);
    assert.equal(
      await db.billingNotificationDelivery.count({
        where: { ...where, clinicId: otherClinicId },
      }),
      0,
    );
    const claim = await claimBillingDelivery(db, delivery, now);
    assert.ok(claim);
    const resolve = () =>
      resolveBillingDelivery(
        db,
        claim,
        async (id) => ({
          id,
          email: "fixture@example.test",
          email_confirmed_at: new Date(+now - 1000).toISOString(),
        }),
        () => now,
      );
    assert.equal((await resolve())?.email, "fixture@example.test");
    await db.billingPayment.update({
      where: { id: payment.id },
      data: { status: "REFUNDED" },
    });
    assert.equal(await resolve(), null);
    // A fresh queue entry exercises the coordinator with a synthetic transport.
    const queued = await db.billingNotificationDelivery.create({
      data: {
        clinicId,
        subscriptionId: subscription.id,
        recipientUserId: userId,
        intentKey: "coordinator:" + payment.id,
        nextAttemptAt: now,
      },
    });
    let sends = 0;
    const stats = await processBillingNotificationBatch(
      db,
      {
        prepare: async (current) =>
          current.id === queued.id
            ? { email: "fixture@example.test", subject: "Test", text: "Test" }
            : null,
        send: async (_message, key, signal) => {
          assert.equal(key, "dentalflow-billing-" + queued.id);
          assert.equal(signal.aborted, false);
          sends++;
          throw new Error("Synthetic ambiguous provider response");
        },
      },
      () => now,
    );
    assert.equal(stats.processed, 1);
    assert.equal(sends, 1);
    const uncertain = await db.billingNotificationDelivery.findUniqueOrThrow({
      where: { id: queued.id },
    });
    assert.equal(uncertain.status, "UNCERTAIN");
    const history = await getBillingNotificationHistory(
      db,
      clinicId,
      userId,
      "UNCERTAIN",
      1,
    );
    assert.ok(history.available);
    assert.equal(history.count, 1);
    assert.equal(history.records[0].id, queued.id);
    assert.equal(history.records[0].category, "Billing notification");
    assert.equal("intentKey" in history.records[0], false);
    assert.equal("recipientUserId" in history.records[0], false);
    const isolated = await getBillingNotificationHistory(
      db,
      otherClinicId,
      userId,
      "ALL",
      1,
    );
    assert.ok(isolated.available);
    assert.equal(isolated.total, 0);
  } finally {
    await db.billingNotificationDelivery.deleteMany({ where });
    await db.billingPayment.delete({ where: { id: payment.id } });
  }
}
