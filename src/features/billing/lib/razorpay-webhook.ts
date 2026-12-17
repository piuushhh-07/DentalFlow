import "server-only";

import { createHash } from "node:crypto";

import {
  BillingPaymentStatus,
  BillingSubscriptionStatus,
  BillingWebhookStatus,
  Prisma,
} from "@prisma/client";
import { z } from "zod";

import { prisma } from "@/lib/db/prisma";
import { webhookLeaseMs } from "./webhook-lease";
import {
  canApplyRazorpayEvent,
  effectiveRenewalPlan,
  isWebhookClaimAvailable,
  nextBillingSubscriptionState,
} from "@/features/billing/lib/billing-validation";
import {
  canConfirmTrialAuthorization,
  hasScheduledProviderTrial,
} from "@/features/billing/lib/trial-window";

const eventEnvelopeSchema = z.object({
  event: z.string().min(1).max(120),
  created_at: z.number().int().positive(),
  payload: z.record(z.string(), z.unknown()),
});

const supportedSubscriptionEvents = new Set([
  "subscription.authenticated",
  "subscription.activated",
  "subscription.charged",
  "subscription.completed",
  "subscription.updated",
  "subscription.pending",
  "subscription.halted",
  "subscription.cancelled",
  "subscription.paused",
  "subscription.resumed",
]);

type SanitizedPayment = Readonly<{
  id: string;
  amount: number;
  currency: string;
  offerIds: readonly string[];
  status: string | null;
  errorCode: string | null;
  invoiceId: string | null;
  createdAt: Date | null;
}>;

type ParsedRazorpayEvent = Readonly<{
  eventId: string;
  eventType: string;
  eventCreatedAt: Date;
  payload: Prisma.InputJsonObject;
  subscription: Readonly<{
    id: string;
    status: string;
    planId: string | null;
    customerId: string | null;
    offerId: string | null;
    currentStart: Date | null;
    currentEnd: Date | null;
  }> | null;
  payment: SanitizedPayment | null;
}>;

export class InvalidRazorpayEventError extends Error {}
export class RazorpayWebhookEventConflictError extends Error {}
export class RazorpayWebhookProcessingBusyError extends Error {}
export class UnknownRazorpaySubscriptionError extends Error {}
export class InvalidRazorpayPaymentError extends Error {}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeJson);
  if (typeof value !== "object" || value === null) return value;

  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, nestedValue]) => [key, canonicalizeJson(nestedValue)]),
  );
}

function readString(
  record: Record<string, unknown>,
  key: string,
): string | null {
  const value = record[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readEpochDate(
  record: Record<string, unknown>,
  key: string,
): Date | null {
  const value = record[key];
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0)
    return null;
  const date = new Date(value * 1000);
  if (!Number.isFinite(date.getTime())) {
    throw new InvalidRazorpayEventError("The provider entity date is invalid.");
  }
  return date;
}

function parsePayment(value: unknown): SanitizedPayment | null {
  const entity = asRecord(asRecord(value)?.entity);
  if (!entity) return null;

  const id = readString(entity, "id");
  const currency = readString(entity, "currency");
  const amount = entity.amount;
  if (
    !id ||
    !currency ||
    !/^[A-Z]{3}$/.test(currency) ||
    typeof amount !== "number" ||
    !Number.isSafeInteger(amount) ||
    amount < 0
  ) {
    throw new InvalidRazorpayEventError(
      "The provider payment entity is incomplete.",
    );
  }
  const offers = asRecord(entity.offers);
  const offerRows = Array.isArray(offers?.items)
    ? offers.items
    : Array.isArray(entity.offers)
      ? entity.offers
      : [];
  const offerIds = offerRows.flatMap((item) => {
    const record = asRecord(item);
    const offerId = record ? readString(record, "id") : null;
    return offerId && /^offer_[A-Za-z0-9]+$/.test(offerId) ? [offerId] : [];
  });
  const directOfferId = readString(entity, "offer_id");
  if (
    directOfferId &&
    /^offer_[A-Za-z0-9]+$/.test(directOfferId) &&
    !offerIds.includes(directOfferId)
  ) {
    offerIds.push(directOfferId);
  }

  return {
    id,
    amount,
    currency,
    offerIds,
    status: readString(entity, "status"),
    errorCode: readString(entity, "error_code"),
    invoiceId: readString(entity, "invoice_id"),
    createdAt: readEpochDate(entity, "created_at"),
  };
}

export function parseRazorpaySubscriptionEvent(
  eventId: string,
  rawBody: string,
): ParsedRazorpayEvent {
  if (!eventId || eventId.length > 120) {
    throw new InvalidRazorpayEventError(
      "A valid provider event ID is required.",
    );
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(rawBody);
  } catch {
    throw new InvalidRazorpayEventError(
      "The provider event is not valid JSON.",
    );
  }

  const envelope = eventEnvelopeSchema.safeParse(decoded);
  if (!envelope.success) {
    throw new InvalidRazorpayEventError("The provider event is malformed.");
  }

  const eventCreatedAt = new Date(envelope.data.created_at * 1000);
  if (!Number.isFinite(eventCreatedAt.getTime())) {
    throw new InvalidRazorpayEventError("The provider event date is invalid.");
  }
  const eventType = envelope.data.event;
  if (!supportedSubscriptionEvents.has(eventType)) {
    return {
      eventId,
      eventType,
      eventCreatedAt,
      payload: { eventType },
      subscription: null,
      payment: null,
    };
  }

  const subscriptionEntity = asRecord(
    asRecord(envelope.data.payload.subscription)?.entity,
  );
  const subscriptionId = subscriptionEntity
    ? readString(subscriptionEntity, "id")
    : null;
  const providerStatus = subscriptionEntity
    ? readString(subscriptionEntity, "status")
    : null;
  if (!subscriptionEntity || !subscriptionId || !providerStatus) {
    throw new InvalidRazorpayEventError(
      "The provider subscription entity is incomplete.",
    );
  }

  const payment = parsePayment(envelope.data.payload.payment);
  if (eventType === "subscription.charged" && !payment) {
    throw new InvalidRazorpayEventError(
      "A charged subscription event must include its provider payment entity.",
    );
  }
  const sanitizedSubscription = {
    id: subscriptionId,
    status: providerStatus,
    planId: readString(subscriptionEntity, "plan_id"),
    customerId: readString(subscriptionEntity, "customer_id"),
    offerId: readString(subscriptionEntity, "offer_id"),
    currentStart: readEpochDate(subscriptionEntity, "current_start"),
    currentEnd: readEpochDate(subscriptionEntity, "current_end"),
  };
  if (
    eventType === "subscription.charged" &&
    (!sanitizedSubscription.currentStart ||
      !sanitizedSubscription.currentEnd ||
      sanitizedSubscription.currentEnd <= sanitizedSubscription.currentStart)
  ) {
    throw new InvalidRazorpayEventError(
      "The charged subscription must include a valid billing period.",
    );
  }
  const sanitizedPayload: Prisma.InputJsonObject = {
    eventType,
    subscription: {
      id: sanitizedSubscription.id,
      status: sanitizedSubscription.status,
      planId: sanitizedSubscription.planId,
      customerId: sanitizedSubscription.customerId,
      offerId: sanitizedSubscription.offerId,
      currentStart: sanitizedSubscription.currentStart?.toISOString() ?? null,
      currentEnd: sanitizedSubscription.currentEnd?.toISOString() ?? null,
    },
    payment: payment
      ? {
          id: payment.id,
          amount: payment.amount,
          currency: payment.currency,
          offerIds: [...payment.offerIds],
          status: payment.status,
          errorCode: payment.errorCode,
          invoiceId: payment.invoiceId,
          createdAt: payment.createdAt?.toISOString() ?? null,
        }
      : null,
  };

  return {
    eventId,
    eventType,
    eventCreatedAt,
    payload: sanitizedPayload,
    subscription: sanitizedSubscription,
    payment,
  };
}

async function storeWebhookEvent(event: ParsedRazorpayEvent) {
  try {
    return await prisma.billingWebhookEvent.create({
      data: {
        providerEventId: event.eventId,
        eventType: event.eventType,
        eventCreatedAt: event.eventCreatedAt,
        payload: event.payload,
      },
    });
  } catch (error) {
    if (
      !(error instanceof Prisma.PrismaClientKnownRequestError) ||
      error.code !== "P2002"
    ) {
      throw error;
    }

    const existing = await prisma.billingWebhookEvent.findUnique({
      where: { providerEventId: event.eventId },
    });
    if (!existing) throw error;
    if (
      existing.eventType !== event.eventType ||
      existing.eventCreatedAt.getTime() !== event.eventCreatedAt.getTime() ||
      JSON.stringify(canonicalizeJson(existing.payload)) !==
        JSON.stringify(canonicalizeJson(event.payload))
    ) {
      throw new RazorpayWebhookEventConflictError(
        "A provider event ID was reused with different content.",
      );
    }
    return existing;
  }
}

async function claimWebhookEvent(eventId: string): Promise<Date | null> {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - webhookLeaseMs);
  const event = await prisma.billingWebhookEvent.findUnique({
    where: { providerEventId: eventId },
    select: { status: true, processingStartedAt: true },
  });
  if (!event) throw new Error("The persisted provider event is unavailable.");
  if (event.status === BillingWebhookStatus.PROCESSED) return null;
  if (
    !isWebhookClaimAvailable(
      event.status,
      event.processingStartedAt,
      now,
      webhookLeaseMs,
    )
  ) {
    throw new RazorpayWebhookProcessingBusyError(
      "The provider event is already being processed.",
    );
  }

  const claimed = await prisma.billingWebhookEvent.updateMany({
    where: {
      providerEventId: eventId,
      OR: [
        {
          status: {
            in: [BillingWebhookStatus.PENDING, BillingWebhookStatus.FAILED],
          },
        },
        {
          status: BillingWebhookStatus.PROCESSING,
          processingStartedAt: { lte: staleBefore },
        },
        // A missing lease cannot finalize through the timestamp fence.
        // Reclaim it atomically instead of leaving it stuck forever.
        {
          status: BillingWebhookStatus.PROCESSING,
          processingStartedAt: null,
        },
      ],
    },
    data: {
      status: BillingWebhookStatus.PROCESSING,
      processingStartedAt: now,
      attemptCount: { increment: 1 },
      lastError: null,
    },
  });

  if (claimed.count === 1) return now;
  const latest = await prisma.billingWebhookEvent.findUnique({
    where: { providerEventId: eventId },
    select: { status: true },
  });
  if (latest?.status === BillingWebhookStatus.PROCESSED) return null;
  throw new RazorpayWebhookProcessingBusyError(
    "The provider event is already being processed.",
  );
}

async function persistPayment(
  transaction: Prisma.TransactionClient,
  event: ParsedRazorpayEvent,
  subscription: {
    id: string;
    clinicId: string;
    planVersion: {
      providerPlanId: string | null;
      amountMinor: number;
      currency: string;
      code: string;
    };
  },
): Promise<boolean> {
  const payment = event.payment;
  if (!payment) return false;

  const paymentStatus =
    event.eventType === "subscription.charged"
      ? BillingPaymentStatus.SUCCEEDED
      : event.eventType === "subscription.pending" ||
          event.eventType === "subscription.halted"
        ? BillingPaymentStatus.FAILED
        : null;
  if (!paymentStatus) return false;

  const expectedProviderStatus =
    paymentStatus === BillingPaymentStatus.SUCCEEDED ? "captured" : "failed";
  if (payment.status !== expectedProviderStatus) {
    throw new InvalidRazorpayPaymentError(
      "The provider payment status does not match the subscription event.",
    );
  }

  const existing = await transaction.billingPayment.findUnique({
    where: { providerPaymentId: payment.id },
    select: {
      id: true,
      clinicId: true,
      subscriptionId: true,
      status: true,
      amountMinor: true,
      currency: true,
      providerInvoiceId: true,
    },
  });
  if (existing) {
    if (
      existing.clinicId !== subscription.clinicId ||
      existing.subscriptionId !== subscription.id
    ) {
      throw new Error(
        "The provider payment is associated with another clinic.",
      );
    }
    if (
      existing.amountMinor !== payment.amount ||
      existing.currency !== payment.currency
    ) {
      throw new InvalidRazorpayPaymentError(
        "The provider payment details do not match the existing payment record.",
      );
    }
    if (
      existing.providerInvoiceId !== null &&
      payment.invoiceId !== null &&
      existing.providerInvoiceId !== payment.invoiceId
    ) {
      throw new InvalidRazorpayPaymentError(
        "The provider invoice does not match the existing payment record.",
      );
    }
    // A captured payment is final. Replays must not change subscription state
    // or be checked against a later plan's price.
    if (existing.status === BillingPaymentStatus.SUCCEEDED) return true;
  }

  // Only a new capture (including recovery of a failed payment) can extend
  // access. Its price alone cannot identify the plan in effect for this period.
  if (
    paymentStatus === BillingPaymentStatus.SUCCEEDED &&
    (!subscription.planVersion.providerPlanId ||
      event.subscription?.planId !== subscription.planVersion.providerPlanId)
  ) {
    throw new InvalidRazorpayPaymentError(
      "The captured payment does not match the effective subscription plan.",
    );
  }

  const couponRedemption =
    paymentStatus === BillingPaymentStatus.SUCCEEDED
      ? await transaction.platformCouponRedemption.findFirst({
          where: {
            subscriptionId: subscription.id,
            status: { in: ["RESERVED", "REDEEMED"] },
          },
          orderBy: [{ redeemedAt: "desc" }, { createdAt: "desc" }],
          select: {
            couponCode: true,
            couponVersion: true,
            planCode: true,
            percent: true,
            discountDurationCycles: true,
            startsAt: true,
            endsAt: true,
            originalMinor: true,
            discountMinor: true,
            expectedMinor: true,
            providerOfferId: true,
            termHash: true,
          },
        })
      : null;
  if (couponRedemption) {
    const recomputedHash = createHash("sha256")
      .update(
        JSON.stringify({
          code: couponRedemption.couponCode,
          version: couponRedemption.couponVersion,
          planCode: couponRedemption.planCode,
          percent: couponRedemption.percent,
          startsAt: couponRedemption.startsAt.toISOString(),
          endsAt: couponRedemption.endsAt.toISOString(),
          duration: couponRedemption.discountDurationCycles,
          providerOfferId: couponRedemption.providerOfferId,
          originalMinor: couponRedemption.originalMinor,
          discountMinor: couponRedemption.discountMinor,
          expectedMinor: couponRedemption.expectedMinor,
        }),
      )
      .digest("hex");
    if (
      couponRedemption.planCode !== subscription.planVersion.code ||
      couponRedemption.originalMinor !== subscription.planVersion.amountMinor ||
      couponRedemption.expectedMinor !==
        subscription.planVersion.amountMinor - couponRedemption.discountMinor ||
      couponRedemption.discountDurationCycles !== 1 ||
      recomputedHash !== couponRedemption.termHash
    ) {
      throw new InvalidRazorpayPaymentError(
        "The provider discount does not match the immutable checkout terms.",
      );
    }
  }

  const priorSuccessfulPayments =
    paymentStatus === BillingPaymentStatus.SUCCEEDED
      ? await transaction.billingPayment.count({
          where: {
            subscriptionId: subscription.id,
            status: BillingPaymentStatus.SUCCEEDED,
          },
        })
      : 0;
  if (
    couponRedemption &&
    (event.subscription?.offerId !== couponRedemption.providerOfferId ||
      (priorSuccessfulPayments === 0 &&
        !payment.offerIds.includes(couponRedemption.providerOfferId)) ||
      (payment.offerIds.length > 0 &&
        payment.offerIds.some(
          (offerId) => offerId !== couponRedemption.providerOfferId,
        )))
  ) {
    throw new InvalidRazorpayPaymentError(
      "The provider payment offer does not match the immutable checkout terms.",
    );
  }
  const expectedAmount =
    couponRedemption && priorSuccessfulPayments === 0
      ? couponRedemption.expectedMinor
      : subscription.planVersion.amountMinor;
  if (
    payment.amount !== expectedAmount ||
    payment.currency !== subscription.planVersion.currency
  ) {
    throw new InvalidRazorpayPaymentError(
      "The provider payment amount or currency does not match the subscription plan.",
    );
  }

  if (existing) {
    if (paymentStatus === BillingPaymentStatus.SUCCEEDED) {
      await transaction.billingPayment.updateMany({
        where: { id: existing.id, clinicId: subscription.clinicId },
        data: {
          status: BillingPaymentStatus.SUCCEEDED,
          paidAt: payment.createdAt ?? event.eventCreatedAt,
          providerInvoiceId: existing.providerInvoiceId ?? payment.invoiceId,
          failureCode: null,
        },
      });
    }
    return false;
  }

  await transaction.billingPayment.create({
    data: {
      clinicId: subscription.clinicId,
      subscriptionId: subscription.id,
      providerPaymentId: payment.id,
      providerInvoiceId: payment.invoiceId,
      amountMinor: payment.amount,
      currency: payment.currency,
      status: paymentStatus,
      failureCode:
        paymentStatus === BillingPaymentStatus.FAILED
          ? (payment.errorCode?.slice(0, 120) ?? "PAYMENT_FAILED")
          : null,
      paidAt:
        paymentStatus === BillingPaymentStatus.SUCCEEDED
          ? (payment.createdAt ?? event.eventCreatedAt)
          : null,
    },
  });
  return false;
}

async function applySubscriptionEvent(
  transaction: Prisma.TransactionClient,
  event: ParsedRazorpayEvent,
): Promise<void> {
  const providerSubscription = event.subscription;
  if (!providerSubscription) return;

  const subscription = await transaction.clinicSubscription.findUnique({
    where: { providerSubscriptionId: providerSubscription.id },
    select: {
      id: true,
      clinicId: true,
      status: true,
      currentPeriodStart: true,
      currentPeriodEnd: true,
      trialEndsAt: true,
      trialStartedAt: true,
      checkoutExpiresAt: true,
      providerCheckoutAttemptedAt: true,
      providerSubscriptionId: true,
      graceUntil: true,
      cancelAtPeriodEnd: true,
      lastProviderEventCreatedAt: true,
      payments: {
        where: { status: BillingPaymentStatus.SUCCEEDED },
        select: { id: true },
        take: 1,
      },
      planVersion: {
        select: {
          code: true,
          graceDays: true,
          amountMinor: true,
          currency: true,
          providerPlanId: true,
        },
      },
      pendingPlanChangeAt: true,
      pendingPlanVersion: {
        select: {
          code: true,
          providerPlanId: true,
          currency: true,
          amountMinor: true,
          graceDays: true,
          id: true,
        },
      },
    },
  });
  if (!subscription) throw new UnknownRazorpaySubscriptionError();

  if (
    subscription.status === BillingSubscriptionStatus.CHECKOUT_PENDING &&
    subscription.trialEndsAt &&
    event.eventType === "subscription.authenticated"
  ) {
    if (
      !canConfirmTrialAuthorization(
        subscription,
        {
          eventType: event.eventType,
          providerStatus: providerSubscription.status,
          eventCreatedAt: event.eventCreatedAt,
        },
        providerSubscription.planId,
        subscription.planVersion.providerPlanId,
      ) ||
      !canApplyRazorpayEvent(
        subscription.lastProviderEventCreatedAt,
        event.eventCreatedAt,
      )
    ) {
      throw new InvalidRazorpayEventError(
        "The provider trial authorization does not match its reservation.",
      );
    }
    const confirmed = await transaction.clinicSubscription.updateMany({
      where: {
        id: subscription.id,
        clinicId: subscription.clinicId,
        status: BillingSubscriptionStatus.CHECKOUT_PENDING,
        trialStartedAt: null,
        lastProviderEventCreatedAt: subscription.lastProviderEventCreatedAt,
      },
      data: {
        status: BillingSubscriptionStatus.TRIALING,
        trialStartedAt: event.eventCreatedAt,
        lastProviderEventCreatedAt: event.eventCreatedAt,
        providerCustomerId: providerSubscription.customerId ?? undefined,
      },
    });
    if (confirmed.count !== 1) {
      throw new RazorpayWebhookProcessingBusyError();
    }
    return;
  }

  if (
    event.eventType === "subscription.charged" &&
    subscription.payments.length === 0 &&
    hasScheduledProviderTrial(subscription) &&
    subscription.trialEndsAt &&
    (event.eventCreatedAt < subscription.trialEndsAt ||
      !providerSubscription.currentStart ||
      providerSubscription.currentStart < subscription.trialEndsAt ||
      providerSubscription.planId !== subscription.planVersion.providerPlanId)
  ) {
    throw new InvalidRazorpayPaymentError(
      "The first trial charge does not match the scheduled billing period.",
    );
  }

  const renewalPlan = effectiveRenewalPlan(
    subscription.pendingPlanVersion,
    subscription.pendingPlanChangeAt ?? subscription.currentPeriodEnd,
    providerSubscription.planId,
    providerSubscription.currentStart,
  );
  const planVersion = renewalPlan ?? subscription.planVersion;
  const capturedReplay = await persistPayment(transaction, event, {
    ...subscription,
    planVersion,
  });
  if (capturedReplay) return;
  // A late notification can carry a newer event timestamp for an older
  // captured period. Keep the payment record, but never shorten or rewind
  // a previously established paid billing window.
  if (
    event.eventType === "subscription.charged" &&
    subscription.payments.length > 0 &&
    ((subscription.currentPeriodStart &&
      providerSubscription.currentStart &&
      providerSubscription.currentStart < subscription.currentPeriodStart) ||
      (subscription.currentPeriodEnd &&
        providerSubscription.currentEnd &&
        providerSubscription.currentEnd < subscription.currentPeriodEnd))
  ) {
    return;
  }
  // Do not consume the event watermark or activate a new plan on an
  // active notification before the corresponding charge is captured.
  if (
    renewalPlan &&
    event.eventType !== "subscription.charged" &&
    providerSubscription.status === "active"
  ) {
    return;
  }
  const next = nextBillingSubscriptionState(
    subscription,
    {
      eventType: event.eventType,
      eventCreatedAt: event.eventCreatedAt,
      providerStatus: providerSubscription.status,
    },
    planVersion.graceDays,
    // persistPayment has already validated and recorded this charge in this transaction.
    event.eventType === "subscription.charged" ||
      subscription.payments.length > 0,
  );
  if (next === subscription) return;

  const updated = await transaction.clinicSubscription.updateMany({
    where: {
      id: subscription.id,
      clinicId: subscription.clinicId,
      lastProviderEventCreatedAt: subscription.lastProviderEventCreatedAt,
    },
    data: {
      status: next.status,
      ...(renewalPlan && event.eventType === "subscription.charged"
        ? {
            planVersionId: renewalPlan.id,
            pendingPlanVersionId: null,
            pendingPlanChangeAt: null,
          }
        : {}),
      lastProviderEventCreatedAt: event.eventCreatedAt,
      ...(event.eventType === "subscription.charged"
        ? {
            currentPeriodStart: providerSubscription.currentStart ?? undefined,
            currentPeriodEnd: providerSubscription.currentEnd ?? undefined,
          }
        : {}),
      graceUntil: next.graceUntil,
      cancelAtPeriodEnd: next.cancelAtPeriodEnd,
      cancelledAt:
        next.status === BillingSubscriptionStatus.CANCELLED
          ? event.eventCreatedAt
          : undefined,
      providerCustomerId: providerSubscription.customerId ?? undefined,
    },
  });
  if (updated.count !== 1) {
    throw new RazorpayWebhookProcessingBusyError(
      "The subscription changed during provider event processing.",
    );
  }
}

export async function processRazorpayWebhook(
  eventId: string,
  rawBody: string,
): Promise<"processed" | "duplicate"> {
  const event = parseRazorpaySubscriptionEvent(eventId, rawBody);
  const stored = await storeWebhookEvent(event);
  if (stored.status === BillingWebhookStatus.PROCESSED) return "duplicate";

  const claimStartedAt = await claimWebhookEvent(eventId);
  if (!claimStartedAt) return "duplicate";

  try {
    await prisma.$transaction(
      async (transaction) => {
        await applySubscriptionEvent(transaction, event);
        const finalized = await transaction.billingWebhookEvent.updateMany({
          where: {
            providerEventId: eventId,
            status: BillingWebhookStatus.PROCESSING,
            processingStartedAt: claimStartedAt,
          },
          data: {
            status: BillingWebhookStatus.PROCESSED,
            processedAt: new Date(),
            processingStartedAt: null,
          },
        });
        if (finalized.count !== 1) {
          throw new RazorpayWebhookProcessingBusyError(
            "The provider event processing lease was reclaimed.",
          );
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        timeout: 10_000,
      },
    );
    return "processed";
  } catch (error) {
    await prisma.billingWebhookEvent.updateMany({
      where: {
        providerEventId: eventId,
        status: BillingWebhookStatus.PROCESSING,
        processingStartedAt: claimStartedAt,
      },
      data: {
        status: BillingWebhookStatus.FAILED,
        processingStartedAt: null,
        lastError:
          error instanceof UnknownRazorpaySubscriptionError
            ? "SUBSCRIPTION_NOT_LINKED"
            : "PROCESSING_FAILED",
      },
    });
    console.error("Razorpay webhook processing failed", {
      eventType: event.eventType,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    throw error;
  }
}
