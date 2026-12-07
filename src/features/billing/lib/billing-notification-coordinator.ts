import type { Prisma } from "@prisma/client";

import {
  claimBillingDelivery,
  expireBillingDeliveryClaim,
  finishBillingDelivery,
} from "./billing-delivery-state";
import { enqueueClinicBillingNotifications } from "./billing-notification-queue";

type Database = Pick<
  Prisma.TransactionClient,
  | "clinic"
  | "clinicSubscription"
  | "clinicMembership"
  | "billingPayment"
  | "billingNotificationDelivery"
>;

type Claim = NonNullable<Awaited<ReturnType<typeof claimBillingDelivery>>>;
type Outcome = Parameters<typeof finishBillingDelivery>[2];
type Message = { email: string; subject: string; text: string };

export type BillingScanCursor = {
  clinicId: string;
  membershipId: string | null;
};

const SCAN_LIMIT = 10;
const DELIVERY_LIMIT = 20;
const BUDGET_MS = 20_000;
const SEND_TIMEOUT_MS = 10_000;

export async function scanBillingNotificationPage(
  db: Database,
  cursor: BillingScanCursor | null,
  clock = () => new Date(),
) {
  const started = clock();
  const clinics = await db.clinic.findMany({
    where: {
      billingSubscriptions: { some: {} },
      ...(cursor
        ? {
            id: cursor.membershipId
              ? { gte: cursor.clinicId }
              : { gt: cursor.clinicId },
          }
        : {}),
    },
    orderBy: { id: "asc" },
    take: SCAN_LIMIT,
    select: { id: true },
  });
  let nextCursor = cursor;
  let inserted = 0;
  for (const clinic of clinics) {
    if (+clock() - +started >= BUDGET_MS) {
      return { inserted, nextCursor, complete: false };
    }
    const membershipId =
      cursor?.clinicId === clinic.id ? cursor.membershipId : null;
    const page = await enqueueClinicBillingNotifications(
      db,
      clinic.id,
      clock(),
      membershipId ?? undefined,
    );
    inserted += page.inserted;
    nextCursor = { clinicId: clinic.id, membershipId: page.nextCursor };
    if (page.nextCursor) return { inserted, nextCursor, complete: false };
  }
  const complete = clinics.length < SCAN_LIMIT;
  return { inserted, nextCursor: complete ? null : nextCursor, complete };
}

export async function processBillingNotificationBatch(
  db: Database,
  dependencies: {
    prepare: (claim: Claim) => Promise<Message | null>;
    send: (
      message: Message,
      idempotencyKey: string,
      signal: AbortSignal,
    ) => Promise<Outcome>;
  },
  clock = () => new Date(),
) {
  const started = clock();
  const withinBudget = () => +clock() - +started < BUDGET_MS;
  const stats = { expired: 0, processed: 0, leaseLost: 0 };
  const expired = await db.billingNotificationDelivery.findMany({
    where: { status: "PROCESSING", processingUntil: { lte: started } },
    orderBy: [{ processingUntil: "asc" }, { id: "asc" }],
    take: DELIVERY_LIMIT,
    select: { id: true, clinicId: true },
  });
  for (const scope of expired) {
    if (!withinBudget()) return stats;
    if (await expireBillingDeliveryClaim(db, scope, clock())) stats.expired++;
  }
  const due = await db.billingNotificationDelivery.findMany({
    where: {
      status: { in: ["PENDING", "RETRY"] },
      attemptCount: { lt: 5 },
      nextAttemptAt: { lte: clock() },
    },
    orderBy: [{ nextAttemptAt: "asc" }, { id: "asc" }],
    take: DELIVERY_LIMIT,
    select: { id: true, clinicId: true },
  });
  for (const scope of due) {
    if (!withinBudget()) break;
    const claim = await claimBillingDelivery(db, scope, clock());
    if (!claim) continue;
    let message: Message | null;
    let outcome: Outcome = { kind: "skip" };
    try {
      message = await dependencies.prepare(claim);
    } catch {
      // No provider request has been attempted.
      message = null;
      outcome = { kind: "retryable-rejection" };
    }
    if (message) {
      if (!withinBudget()) {
        outcome = { kind: "retryable-rejection" };
      } else {
        try {
          outcome = await dependencies.send(
            message,
            "dentalflow-billing-" + claim.id,
            AbortSignal.timeout(SEND_TIMEOUT_MS),
          );
        } catch {
          // The provider may have accepted the request before the error.
          outcome = { kind: "uncertain" };
        }
      }
    }
    if (await finishBillingDelivery(db, claim, outcome, clock())) {
      stats.processed++;
    } else {
      stats.leaseLost++;
    }
  }
  return stats;
}
