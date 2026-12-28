import type { Prisma } from "@prisma/client";

import {
  cancellationEmailIntent,
  paymentEmailIntent,
  reminderEmailIntent,
} from "./billing-email-intent";
import { billingReminder } from "./billing-reminder";

type Database = Pick<
  Prisma.TransactionClient,
  | "clinicSubscription"
  | "clinicMembership"
  | "billingPayment"
  | "billingNotificationDelivery"
>;

const WINDOW_MS = 3 * 86_400_000;
const OWNER_PAGE_SIZE = 25;
const PAYMENT_LIMIT = 100;

export async function enqueueClinicBillingNotifications(
  db: Database,
  clinicId: string,
  now: Date,
  afterMembershipId?: string,
) {
  const subscription = await db.clinicSubscription.findFirst({
    where: { clinicId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: {
      planVersion: { select: { amountMinor: true, currency: true } },
      pendingPlanVersion: { select: { id: true } },
      payments: {
        where: { clinicId, status: "SUCCEEDED" },
        take: 1,
        select: { status: true },
      },
    },
  });
  if (!subscription) return { inserted: 0, nextCursor: null };
  const scope = { clinicId, subscriptionId: subscription.id };
  const since = new Date(+now - WINDOW_MS);
  const owners = await db.clinicMembership.findMany({
    where: {
      clinicId,
      role: "OWNER",
      active: true,
      revokedAt: null,
      ...(afterMembershipId ? { id: { gt: afterMembershipId } } : {}),
    },
    orderBy: { id: "asc" },
    take: OWNER_PAGE_SIZE + 1,
    select: { id: true, userId: true, createdAt: true },
  });
  const payments = await db.billingPayment.findMany({
    where: {
      ...scope,
      OR: [
        { status: "SUCCEEDED", paidAt: { gte: since, lte: now } },
        { status: "FAILED", createdAt: { gte: since, lte: now } },
      ],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAYMENT_LIMIT + 1,
    select: {
      id: true,
      clinicId: true,
      subscriptionId: true,
      status: true,
      amountMinor: true,
      currency: true,
      paidAt: true,
      createdAt: true,
    },
  });
  if (payments.length > PAYMENT_LIMIT) {
    throw new Error("Billing notification payment scan limit exceeded.");
  }

  const candidates: Array<{ key: string; occurredAt: Date }> = [];
  const reminder = billingReminder(subscription, now);
  const reminderIntent = reminder && reminderEmailIntent(scope, reminder, now);
  if (reminderIntent) {
    candidates.push({ key: reminderIntent.key, occurredAt: now });
  }
  const cancelledAt = subscription.cancelledAt;
  if (cancelledAt && +cancelledAt >= +since && +cancelledAt <= +now) {
    const intent = cancellationEmailIntent(
      scope,
      subscription.status,
      cancelledAt,
    );
    if (intent) candidates.push({ key: intent.key, occurredAt: cancelledAt });
  }
  // Only a pending recovery notice needs evidence of a later capture.
  const recovering = ["PAST_DUE", "GRACE_PERIOD"].includes(subscription.status);
  const latestSuccess =
    recovering && payments.some((payment) => payment.status === "FAILED")
      ? await db.billingPayment.findFirst({
          where: { ...scope, status: "SUCCEEDED", paidAt: { not: null } },
          orderBy: { paidAt: "desc" },
          select: { paidAt: true },
        })
      : null;
  for (const payment of payments) {
    if (
      payment.status === "FAILED" &&
      (!recovering ||
        (latestSuccess?.paidAt && +latestSuccess.paidAt >= +payment.createdAt))
    ) {
      continue;
    }
    const intent = paymentEmailIntent(scope, payment);
    if (intent) {
      candidates.push({
        key: intent.key,
        occurredAt: payment.paidAt ?? payment.createdAt,
      });
    }
  }

  const page = owners.slice(0, OWNER_PAGE_SIZE);
  const rows = page.flatMap((owner) =>
    candidates
      .filter((candidate) => +candidate.occurredAt >= +owner.createdAt)
      .map((candidate) => ({
        ...scope,
        recipientUserId: owner.userId,
        intentKey: candidate.key,
        nextAttemptAt: now,
      })),
  );
  const result = rows.length
    ? await db.billingNotificationDelivery.createMany({
        data: rows,
        skipDuplicates: true,
      })
    : { count: 0 };
  return {
    inserted: result.count,
    nextCursor:
      owners.length > OWNER_PAGE_SIZE ? page[page.length - 1].id : null,
  };
}
