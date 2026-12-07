import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";

type Database = Pick<Prisma.TransactionClient, "billingNotificationDelivery">;

type Scope = Readonly<{ id: string; clinicId: string }>;

type Claim = Scope &
  Readonly<{
    processingToken: string;
    attemptCount: number;
  }>;

type Outcome =
  | { kind: "accepted"; providerMessageId: string }
  | { kind: "retryable-rejection" }
  | { kind: "permanent-rejection" }
  | { kind: "uncertain" }
  | { kind: "skip" };

const MAX_ATTEMPTS = 5;
const LEASE_MS = 300_000;

export async function claimBillingDelivery(
  db: Database,
  scope: Scope,
  now: Date,
): Promise<Claim | null> {
  const processingToken = randomUUID();
  const result = await db.billingNotificationDelivery.updateMany({
    where: {
      id: scope.id,
      clinicId: scope.clinicId,
      status: { in: ["PENDING", "RETRY"] },
      nextAttemptAt: { lte: now },
      attemptCount: { lt: MAX_ATTEMPTS },
    },
    data: {
      status: "PROCESSING",
      processingToken,
      processingUntil: new Date(+now + LEASE_MS),
      attemptCount: { increment: 1 },
    },
  });
  if (result.count !== 1) return null;
  const record = await db.billingNotificationDelivery.findFirst({
    where: {
      id: scope.id,
      clinicId: scope.clinicId,
      processingToken,
      status: "PROCESSING",
    },
    select: { attemptCount: true },
  });
  return record ? { ...scope, processingToken, ...record } : null;
}

export async function finishBillingDelivery(
  db: Database,
  claim: Claim,
  outcome: Outcome,
  now: Date,
) {
  let data: Prisma.BillingNotificationDeliveryUpdateManyMutationInput;
  switch (outcome.kind) {
    case "accepted":
      data = /^[\x21-\x7e]{1,128}$/.test(outcome.providerMessageId)
        ? {
            status: "SENT",
            providerMessageId: outcome.providerMessageId,
            sentAt: now,
          }
        : { status: "UNCERTAIN" };
      break;
    case "retryable-rejection":
      data =
        claim.attemptCount >= MAX_ATTEMPTS
          ? { status: "DEAD" }
          : {
              status: "RETRY",
              nextAttemptAt: new Date(
                +now + 60_000 * 2 ** (claim.attemptCount - 1),
              ),
            };
      break;
    case "permanent-rejection":
      data = { status: "DEAD" };
      break;
    case "skip":
      data = { status: "SKIPPED" };
      break;
    case "uncertain":
      data = { status: "UNCERTAIN" };
      break;
  }
  const result = await db.billingNotificationDelivery.updateMany({
    where: {
      id: claim.id,
      clinicId: claim.clinicId,
      status: "PROCESSING",
      attemptCount: claim.attemptCount,
      processingToken: claim.processingToken,
      processingUntil: { gt: now },
    },
    data: { ...data, processingToken: null, processingUntil: null },
  });
  return result.count === 1;
}

export async function expireBillingDeliveryClaim(
  db: Database,
  scope: Scope,
  now: Date,
) {
  const result = await db.billingNotificationDelivery.updateMany({
    where: {
      id: scope.id,
      clinicId: scope.clinicId,
      status: "PROCESSING",
      processingUntil: { lte: now },
    },
    data: {
      status: "UNCERTAIN",
      processingToken: null,
      processingUntil: null,
    },
  });
  return result.count === 1;
}
