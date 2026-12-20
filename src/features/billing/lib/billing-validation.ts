import { remainingTrialDays } from "./trial-window";
import {
  BillingSubscriptionStatus,
  BillingWebhookStatus,
} from "@prisma/client/browser";
import { z } from "zod";

export const billingFeaturesSchema = z
  .object({
    fullInsuranceClaims: z.boolean().default(false),
    inventoryManagement: z.boolean().default(false),
    dentalLabManagement: z.boolean().default(false),
    expenseManagement: z.boolean().default(false),
    advancedPermissions: z.boolean().default(false),
    publicBooking: z.boolean().default(false),
    advancedReports: z.boolean().default(false),
    sterilisationTracking: z.boolean().default(false),
    equipmentManagement: z.boolean().default(false),
    multiBranchManagement: z.boolean().default(false),
    consolidatedFinance: z.boolean().default(false),
    interBranchTransfers: z.boolean().default(false),
  })
  .strict();

export const billingEntitlementsSchema = z
  .object({
    maxPatients: z.number().int().positive().nullable().optional(),
    maxMonthlyAppointments: z.number().int().positive().nullable().optional(),
    maxDentists: z.number().int().positive().nullable().optional(),
    maxStaff: z.number().int().positive().nullable().optional(),
    maxBranches: z.number().int().positive().nullable().optional(),
    features: billingFeaturesSchema.default({
      fullInsuranceClaims: false,
      inventoryManagement: false,
      dentalLabManagement: false,
      expenseManagement: false,
      advancedPermissions: false,
      publicBooking: false,
      advancedReports: false,
      sterilisationTracking: false,
      equipmentManagement: false,
      multiBranchManagement: false,
      consolidatedFinance: false,
      interBranchTransfers: false,
    }),
  })
  .strict();

export type BillingEntitlements = z.infer<typeof billingEntitlementsSchema>;
export type BillingFeature = keyof z.infer<typeof billingFeaturesSchema>;

export type BillingStateSnapshot = Readonly<{
  status: BillingSubscriptionStatus;
  lastProviderEventCreatedAt: Date | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  trialEndsAt: Date | null;
  graceUntil: Date | null;
  cancelAtPeriodEnd: boolean;
}>;

export type RazorpaySubscriptionEvent = Readonly<{
  eventType: string;
  eventCreatedAt: Date;
  providerStatus: string;
}>;

export function canApplyRazorpayEvent(
  lastProviderEventCreatedAt: Date | null,
  eventCreatedAt: Date,
): boolean {
  return (
    Number.isFinite(eventCreatedAt.getTime()) &&
    (lastProviderEventCreatedAt === null ||
      eventCreatedAt.getTime() > lastProviderEventCreatedAt.getTime())
  );
}

export function nextBillingSubscriptionState(
  current: BillingStateSnapshot,
  event: RazorpaySubscriptionEvent,
  graceDays: number,
  hasCapturedPayment: boolean,
): BillingStateSnapshot {
  // Mandate confirmation is handled by the verified webhook trial path.
  // Generic status notifications must never unlock or restart a trial.
  if (
    event.eventType === "subscription.authenticated" ||
    (event.eventType === "subscription.updated" &&
      event.providerStatus === "authenticated")
  )
    return current;
  const recovering =
    current.status === BillingSubscriptionStatus.PAST_DUE ||
    current.status === BillingSubscriptionStatus.GRACE_PERIOD;
  // Razorpay timestamps have second precision. A final cancellation wins
  // ties. A verified new capture can roll the paid period forward after an
  // active notice or recover a failure. Replays and older periods are
  // filtered by the webhook transaction before this transition.
  const cancellation =
    event.eventType === "subscription.cancelled" ||
    (event.eventType === "subscription.updated" &&
      event.providerStatus === "cancelled");
  const renewal =
    hasCapturedPayment &&
    event.eventType === "subscription.charged" &&
    (recovering ||
      current.status === BillingSubscriptionStatus.ACTIVE ||
      current.status === BillingSubscriptionStatus.CANCEL_AT_PERIOD_END);
  const winsTie =
    (cancellation || renewal) &&
    current.lastProviderEventCreatedAt?.getTime() ===
      event.eventCreatedAt.getTime();
  if (
    // Provider completion is terminal. Late receipts are recorded separately
    // by the webhook and must not reopen this mandate or start fresh grace.
    current.status === BillingSubscriptionStatus.EXPIRED ||
    current.status === BillingSubscriptionStatus.CANCELLED ||
    (!winsTie &&
      !canApplyRazorpayEvent(
        current.lastProviderEventCreatedAt,
        event.eventCreatedAt,
      ))
  ) {
    return current;
  }

  const next = providerSubscriptionState(current, event, graceDays);
  if (
    // Pausing retains a failed payment's deadline. Resuming without a new
    // capture must not erase it and let the next retry restart grace.
    (recovering ||
      (current.status === BillingSubscriptionStatus.PAUSED &&
        current.graceUntil !== null)) &&
    event.eventType !== "subscription.charged" &&
    (next.status === BillingSubscriptionStatus.ACTIVE ||
      next.status === BillingSubscriptionStatus.CANCEL_AT_PERIOD_END)
  ) {
    return current;
  }
  // Leave the event watermark available for an out-of-order first charge.
  if (
    !hasCapturedPayment &&
    (next.status === BillingSubscriptionStatus.ACTIVE ||
      next.status === BillingSubscriptionStatus.CANCEL_AT_PERIOD_END ||
      next.status === BillingSubscriptionStatus.GRACE_PERIOD ||
      next.status === BillingSubscriptionStatus.PAST_DUE ||
      (current.status === BillingSubscriptionStatus.CHECKOUT_PENDING &&
        (next.status === BillingSubscriptionStatus.CHECKOUT_PENDING ||
          next.status === BillingSubscriptionStatus.TRIALING)))
  )
    return current;
  return next;
}

function providerSubscriptionState(
  current: BillingStateSnapshot,
  event: RazorpaySubscriptionEvent,
  graceDays: number,
): BillingStateSnapshot {
  const result: BillingStateSnapshot = {
    ...current,
    lastProviderEventCreatedAt: event.eventCreatedAt,
  };

  switch (event.eventType) {
    case "subscription.activated":
    case "subscription.charged":
    case "subscription.resumed":
      if (current.cancelAtPeriodEnd) {
        return {
          ...result,
          status: BillingSubscriptionStatus.CANCEL_AT_PERIOD_END,
          graceUntil: null,
        };
      }
      return {
        ...result,
        status: BillingSubscriptionStatus.ACTIVE,
        graceUntil: null,
      };
    case "subscription.pending":
      return {
        ...result,
        status: BillingSubscriptionStatus.PAST_DUE,
        graceUntil:
          current.graceUntil ?? addDays(event.eventCreatedAt, graceDays),
      };
    case "subscription.halted":
      return {
        ...result,
        status: BillingSubscriptionStatus.GRACE_PERIOD,
        graceUntil:
          current.graceUntil ?? addDays(event.eventCreatedAt, graceDays),
      };
    case "subscription.paused":
      return { ...result, status: BillingSubscriptionStatus.PAUSED };
    case "subscription.cancelled":
      return {
        ...result,
        status: BillingSubscriptionStatus.CANCELLED,
        cancelAtPeriodEnd: false,
      };
    case "subscription.completed":
      return {
        ...result,
        status: BillingSubscriptionStatus.EXPIRED,
        cancelAtPeriodEnd: false,
      };
    case "subscription.updated":
      return withProviderStatus(
        result,
        event.providerStatus,
        event.eventCreatedAt,
        graceDays,
      );
    default:
      return result;
  }
}

function withProviderStatus(
  current: BillingStateSnapshot,
  providerStatus: string,
  eventCreatedAt: Date,
  graceDays: number,
): BillingStateSnapshot {
  switch (providerStatus) {
    case "active":
      if (current.cancelAtPeriodEnd) {
        return {
          ...current,
          status: BillingSubscriptionStatus.CANCEL_AT_PERIOD_END,
        };
      }
      return {
        ...current,
        status: BillingSubscriptionStatus.ACTIVE,
        graceUntil: null,
      };
    case "pending":
      return {
        ...current,
        status: BillingSubscriptionStatus.PAST_DUE,
        graceUntil: current.graceUntil ?? addDays(eventCreatedAt, graceDays),
      };
    case "halted":
      return {
        ...current,
        status: BillingSubscriptionStatus.GRACE_PERIOD,
        graceUntil: current.graceUntil ?? addDays(eventCreatedAt, graceDays),
      };
    case "paused":
      return { ...current, status: BillingSubscriptionStatus.PAUSED };
    case "cancelled":
      return {
        ...current,
        status: BillingSubscriptionStatus.CANCELLED,
        cancelAtPeriodEnd: false,
      };
    case "completed":
    case "expired":
      return {
        ...current,
        status: BillingSubscriptionStatus.EXPIRED,
        cancelAtPeriodEnd: false,
      };
    default:
      return current;
  }
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

export function hasBillingGracePeriodExpired(
  subscription: { status: string; graceUntil: Date | null },
  now = new Date(),
): boolean {
  return (
    (subscription.status === BillingSubscriptionStatus.PAST_DUE ||
      subscription.status === BillingSubscriptionStatus.GRACE_PERIOD) &&
    subscription.graceUntil !== null &&
    subscription.graceUntil <= now
  );
}

// An expired access window is not proof that the payment mandate ended.
export function canReplaceExpiredBillingGrace(
  subscription: {
    status: string;
    graceUntil: Date | null;
    checkoutUnsent: boolean;
  },
  now = new Date(),
): boolean {
  return (
    subscription.checkoutUnsent &&
    hasBillingGracePeriodExpired(subscription, now)
  );
}

export function canUsePaidEntitlements(
  subscription:
    | (Pick<
        BillingStateSnapshot,
        "status" | "currentPeriodEnd" | "trialEndsAt" | "graceUntil"
      > & {
        trialStartedAt?: Date | null;
        providerSubscriptionId?: string | null;
        checkoutExpiresAt?: Date | null;
        providerCheckoutAttemptedAt?: Date | null;
        payments?: ReadonlyArray<{ id: string }>;
      })
    | null,
  now = new Date(),
): boolean {
  if (!subscription) return false;

  switch (subscription.status) {
    case BillingSubscriptionStatus.TRIALING:
      return remainingTrialDays(subscription, now) > 0;
    case BillingSubscriptionStatus.CANCEL_AT_PERIOD_END:
      return Boolean(
        subscription.payments?.length &&
        subscription.currentPeriodEnd &&
        subscription.currentPeriodEnd > now,
      );
    case BillingSubscriptionStatus.ACTIVE:
      if (subscription.providerSubscriptionId) {
        return Boolean(
          subscription.payments?.length &&
          subscription.currentPeriodEnd &&
          subscription.currentPeriodEnd > now,
        );
      }
      return (
        subscription.currentPeriodEnd === null ||
        subscription.currentPeriodEnd > now
      );
    case BillingSubscriptionStatus.PAST_DUE:
    case BillingSubscriptionStatus.GRACE_PERIOD:
      return Boolean(
        (!subscription.providerSubscriptionId ||
          subscription.payments?.length) &&
        subscription.graceUntil &&
        subscription.graceUntil > now,
      );
    default:
      return false;
  }
}

export function isWebhookClaimAvailable(
  status: BillingWebhookStatus,
  processingStartedAt: Date | null,
  now: Date,
  leaseMs: number,
): boolean {
  if (
    status === BillingWebhookStatus.PENDING ||
    status === BillingWebhookStatus.FAILED
  ) {
    return true;
  }
  return (
    status === BillingWebhookStatus.PROCESSING &&
    (processingStartedAt === null ||
      now.getTime() - processingStartedAt.getTime() >= leaseMs)
  );
}

export function effectiveRenewalPlan<
  T extends { providerPlanId: string | null },
>(
  pending: T | null,
  effectiveAt: Date | null,
  providerPlanId: string | null,
  periodStart: Date | null,
): T | null {
  if (
    !providerPlanId ||
    pending?.providerPlanId !== providerPlanId ||
    !effectiveAt ||
    !periodStart ||
    !Number.isFinite(effectiveAt.getTime()) ||
    !Number.isFinite(periodStart.getTime()) ||
    periodStart < effectiveAt
  )
    return null;
  return pending;
}
