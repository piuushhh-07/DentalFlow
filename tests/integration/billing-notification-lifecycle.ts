import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

import { enqueueClinicBillingNotifications } from "@/features/billing/lib/billing-notification-queue";
import { processBillingNotificationBatch } from "@/features/billing/lib/billing-notification-coordinator";
import { resolveBillingDelivery } from "@/features/billing/lib/billing-delivery-recipient";
import { createBillingEmailTransport } from "@/features/billing/lib/billing-email-transport";
import { getBillingNotificationHistory } from "@/features/billing/lib/billing-notification-history";
import { readBillingNotificationHealth } from "@/features/platform-admin/lib/billing-notification-health";

export async function exerciseBillingNotificationLifecycle(
  db: PrismaClient,
  clinicId: string,
  userId: string,
  otherClinicId: string,
) {
  const subscription = await db.clinicSubscription.findFirstOrThrow({
    where: { clinicId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true },
  });
  const now = new Date();
  const payment = await db.billingPayment.create({
    data: {
      clinicId,
      subscriptionId: subscription.id,
      providerPaymentId: "pay_" + randomUUID(),
      status: "SUCCEEDED",
      amountMinor: 49900,
      currency: "INR",
      paidAt: now,
    },
  });
  const where = {
    clinicId,
    subscriptionId: subscription.id,
    intentKey: { endsWith: payment.id },
  };
  const email = "lifecycle@example.test";
  const providerMessageId = randomUUID();
  let clock = now;
  const calls: Array<{ key: string | null; body: string }> = [];
  const send = createBillingEmailTransport(
    {
      BILLING_RESEND_API_KEY: "re_synthetic",
      BILLING_EMAIL_FROM: "billing@example.test",
      BILLING_EMAIL_STAGING_RECIPIENT: email,
    },
    async (_url, init) => {
      calls.push({
        key: new Headers(init?.headers).get("Idempotency-Key"),
        body: String(init?.body),
      });
      return calls.length === 1
        ? Response.json({}, { status: 429 })
        : Response.json({ id: providerMessageId });
    },
  );
  const process = () =>
    processBillingNotificationBatch(
      db,
      {
        prepare: (claim) =>
          resolveBillingDelivery(
            db,
            claim,
            async (id) => ({
              id,
              email,
              email_confirmed_at: new Date(+now - 1000).toISOString(),
            }),
            () => clock,
          ),
        send,
      },
      () => clock,
    );

  try {
    const queued = await enqueueClinicBillingNotifications(db, clinicId, now);
    assert.equal(queued.inserted, 1);
    const delivery = await db.billingNotificationDelivery.findFirstOrThrow({
      where,
    });
    assert.equal(delivery.recipientUserId, userId);
    assert.equal((await process()).processed, 1);
    const retry = await db.billingNotificationDelivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });
    assert.equal(retry.status, "RETRY");
    assert.equal(retry.attemptCount, 1);
    assert.equal(+retry.nextAttemptAt, +now + 60_000);
    assert.equal((await process()).processed, 0);
    assert.equal(calls.length, 1);

    clock = retry.nextAttemptAt;
    assert.equal((await process()).processed, 1);
    const sent = await db.billingNotificationDelivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });
    assert.equal(sent.status, "SENT");
    assert.equal(sent.attemptCount, 2);
    assert.equal(sent.providerMessageId, providerMessageId);
    assert.ok(sent.sentAt);
    assert.equal(+sent.sentAt, +clock);
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0], calls[1]);
    assert.equal(calls[0].key, "dentalflow-billing-" + delivery.id);
    const payload = JSON.parse(calls[0].body);
    assert.deepEqual(payload.to, [email]);
    assert.match(payload.text, /INR 499\.00/);

    const duplicate = await enqueueClinicBillingNotifications(
      db,
      clinicId,
      clock,
    );
    assert.equal(duplicate.inserted, 0);
    assert.equal((await process()).processed, 0);
    assert.equal(calls.length, 2);

    const history = await getBillingNotificationHistory(
      db,
      clinicId,
      userId,
      "SENT",
      1,
    );
    assert.ok(history.available);
    assert.equal(history.count, 1);
    assert.equal(history.records[0].id, delivery.id);
    assert.equal(history.records[0].category, "Payment recorded");
    assert.equal("providerMessageId" in history.records[0], false);
    const isolated = await getBillingNotificationHistory(
      db,
      otherClinicId,
      userId,
      "ALL",
      1,
    );
    assert.ok(isolated.available);
    assert.equal(isolated.total, 0);

    const before = await readBillingNotificationHealth(db, clock);
    const scope = {
      clinicId,
      subscriptionId: subscription.id,
      recipientUserId: userId,
      attemptCount: 1,
    };
    await db.billingNotificationDelivery.createMany({
      data: [
        {
          ...scope,
          intentKey: "monitor-due-" + payment.id,
          status: "PENDING",
          nextAttemptAt: clock,
        },
        {
          ...scope,
          intentKey: "monitor-future-" + payment.id,
          status: "RETRY",
          nextAttemptAt: new Date(+clock + 60_000),
        },
        {
          ...scope,
          intentKey: "monitor-expired-" + payment.id,
          status: "PROCESSING",
          processingToken: randomUUID(),
          processingUntil: clock,
        },
        {
          ...scope,
          intentKey: "monitor-active-" + payment.id,
          status: "PROCESSING",
          processingToken: randomUUID(),
          processingUntil: new Date(+clock + 60_000),
        },
        {
          ...scope,
          intentKey: "monitor-uncertain-" + payment.id,
          status: "UNCERTAIN",
        },
        {
          ...scope,
          intentKey: "monitor-dead-" + payment.id,
          status: "DEAD",
        },
      ],
    });
    const after = await readBillingNotificationHealth(db, clock);
    assert.equal(after.due, before.due + 1);
    assert.equal(after.expired, before.expired + 1);
    assert.equal(after.uncertain, before.uncertain + 1);
    assert.equal(after.dead, before.dead + 1);
  } finally {
    await db.billingNotificationDelivery.deleteMany({ where });
    await db.billingPayment.delete({ where: { id: payment.id } });
  }
}
