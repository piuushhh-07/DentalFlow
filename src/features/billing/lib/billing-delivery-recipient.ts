import type { Prisma } from "@prisma/client";
import { z } from "zod";

import {
  cancellationEmailIntent,
  paymentEmailIntent,
  reminderEmailIntent,
} from "./billing-email-intent";
import { billingReminder } from "./billing-reminder";

type Database = Pick<
  Prisma.TransactionClient,
  "billingNotificationDelivery" | "clinicSubscription" | "billingPayment"
>;

type Claim = {
  id: string;
  clinicId: string;
  processingToken: string;
  attemptCount: number;
};

type AuthAccount = {
  id: string;
  email?: string;
  email_confirmed_at?: string;
  banned_until?: string;
  is_anonymous?: boolean;
};

type Lookup = (userId: string) => Promise<AuthAccount | null>;

export function confirmedBillingEmail(
  userId: string,
  account: AuthAccount | null,
  now: Date,
) {
  if (!account || account.id !== userId || account.is_anonymous) return null;
  const confirmed = Date.parse(account.email_confirmed_at ?? "");
  const bannedUntil = account.banned_until;
  if (
    !Number.isFinite(confirmed) ||
    confirmed > +now ||
    (bannedUntil &&
      (!Number.isFinite(Date.parse(bannedUntil)) ||
        Date.parse(bannedUntil) > +now))
  ) {
    return null;
  }
  const email = z.string().email().max(254).safeParse(account.email);
  return email.success ? email.data : null;
}

const RECENT_MS = 3 * 86_400_000;

function isRecent(date: Date | null, now: Date) {
  return date !== null && +date <= +now && +date >= +now - RECENT_MS;
}

async function currentIntent(
  db: Database,
  record: { clinicId: string; subscriptionId: string; intentKey: string },
  now: Date,
) {
  const { clinicId, subscriptionId, intentKey } = record;
  const scope = { clinicId, subscriptionId };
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
  if (!subscription || subscription.id !== subscriptionId) return null;
  const parts = intentKey.split(":");
  const kind = parts[3];
  if (kind === "PAYMENT_SUCCEEDED" || kind === "PAYMENT_FAILED") {
    const paymentId = z.string().uuid().safeParse(parts[4]);
    if (!paymentId.success) return null;
    const payment = await db.billingPayment.findFirst({
      where: { id: paymentId.data, clinicId, subscriptionId },
    });
    if (!payment) return null;
    if (kind === "PAYMENT_SUCCEEDED") {
      if (!isRecent(payment.paidAt, now)) return null;
    } else if (
      !isRecent(payment.createdAt, now) ||
      !["PAST_DUE", "GRACE_PERIOD"].includes(subscription.status) ||
      (await db.billingPayment.findFirst({
        where: {
          clinicId,
          subscriptionId,
          status: "SUCCEEDED",
          paidAt: { gte: payment.createdAt },
        },
        select: { id: true },
      }))
    ) {
      return null;
    }
    return paymentEmailIntent(scope, payment);
  }
  if (kind === "CANCELLED") {
    return isRecent(subscription.cancelledAt, now)
      ? cancellationEmailIntent(
          scope,
          subscription.status,
          subscription.cancelledAt,
        )
      : null;
  }
  const reminder = billingReminder(subscription, now);
  return reminder ? reminderEmailIntent(scope, reminder, now) : null;
}

export async function resolveBillingDelivery(
  db: Database,
  claim: Claim,
  lookup: Lookup,
  clock: () => Date = () => new Date(),
) {
  const readClaim = (now: Date) =>
    db.billingNotificationDelivery.findFirst({
      where: {
        id: claim.id,
        clinicId: claim.clinicId,
        processingToken: claim.processingToken,
        attemptCount: claim.attemptCount,
        processingUntil: { gt: now },
        status: "PROCESSING",
        recipient: { role: "OWNER", active: true, revokedAt: null },
      },
      select: {
        id: true,
        clinicId: true,
        subscriptionId: true,
        recipientUserId: true,
        intentKey: true,
      },
    });
  const record = await readClaim(clock());
  if (!record) return null;
  const account = await lookup(record.recipientUserId);
  const now = clock();
  const email = confirmedBillingEmail(record.recipientUserId, account, now);
  if (!email) return null;
  const intent = await currentIntent(db, record, now);
  if (!intent || intent.key !== record.intentKey) return null;
  const latest = await readClaim(clock());
  if (
    !latest ||
    latest.recipientUserId !== record.recipientUserId ||
    latest.subscriptionId !== record.subscriptionId ||
    latest.intentKey !== record.intentKey
  ) {
    return null;
  }
  return { email, subject: intent.subject, text: intent.text };
}
