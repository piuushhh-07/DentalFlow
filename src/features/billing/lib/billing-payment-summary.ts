import { remainingTrialDays } from "./trial-window";

type BillingPaymentSummaryInput = {
  status: string;
  providerSubscriptionId: string | null;
  checkoutExpiresAt: Date | null;
  providerCheckoutAttemptedAt: Date | null;
  trialStartedAt: Date | null;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
  graceUntil: Date | null;
  cancelAtPeriodEnd: boolean;
  pendingPlanVersion: unknown;
  planVersion: { amountMinor: number; currency: string };
  payments: readonly { status: string }[];
};

export function billingPaymentSummary(
  subscription: BillingPaymentSummaryInput,
  now: Date,
) {
  const future = (date: Date | null) => date !== null && +date > +now;
  const base = {
    label: "Payment status",
    detail: "Review your subscription details.",
    date: null as Date | null,
    amountMinor: null as number | null,
    currency: subscription.planVersion.currency,
  };
  const status = subscription.status;
  if (["CANCELLED", "EXPIRED", "FAILED"].includes(status))
    return {
      ...base,
      label: "Subscription ended",
      detail: "No upcoming renewal is shown. Choose a plan to restore access.",
    };
  if (subscription.cancelAtPeriodEnd || status === "CANCEL_AT_PERIOD_END")
    return {
      ...base,
      label: "Cancellation scheduled",
      detail: "Check your current period end. No renewal is quoted.",
      date: subscription.currentPeriodEnd,
    };
  if (status === "CHECKOUT_PENDING")
    return {
      ...base,
      label: "Checkout pending",
      detail: future(subscription.checkoutExpiresAt)
        ? "Complete provider authorization. Workspace access is not confirmed."
        : "Checkout is not confirmed. Contact support before retrying.",
      date: subscription.checkoutExpiresAt,
    };
  if (status === "TRIALING") {
    const days = remainingTrialDays(subscription, now);
    if (!days)
      return {
        ...base,
        label: "Trial access ended",
        detail:
          "Await verified payment or contact support. No charge is assumed.",
      };
    if (!subscription.providerSubscriptionId)
      return {
        ...base,
        label: "Legacy free trial",
        detail: "No automatic subscription charge is scheduled by this trial.",
        date: subscription.trialEndsAt,
      };
    return {
      ...base,
      label: "Scheduled first subscription charge",
      detail: `${days} trial days remaining. Subject to provider confirmation.`,
      date: subscription.trialEndsAt,
      amountMinor: subscription.planVersion.amountMinor,
    };
  }
  if (status === "PAST_DUE" || status === "GRACE_PERIOD")
    return {
      ...base,
      label: future(subscription.graceUntil)
        ? "Payment recovery required"
        : "Payment recovery overdue",
      detail:
        "Check the provider payment status or contact support. Access depends on verified payment and grace eligibility.",
      date: subscription.graceUntil,
    };
  if (status === "ACTIVE") {
    if (
      !subscription.providerSubscriptionId ||
      !subscription.payments.some(
        (payment) => payment.status === "SUCCEEDED",
      ) ||
      !future(subscription.currentPeriodEnd)
    )
      return {
        ...base,
        label: "Renewal not confirmed",
        detail:
          "Refresh billing or contact support for verified payment status.",
      };
    if (subscription.pendingPlanVersion)
      return {
        ...base,
        label: "Plan change pending",
        detail: "The next amount is not confirmed by the provider.",
        date: subscription.currentPeriodEnd,
      };
    return {
      ...base,
      label: "Expected renewal",
      detail:
        "Estimated from the current paid period, not a provider guarantee.",
      date: subscription.currentPeriodEnd,
      amountMinor: subscription.planVersion.amountMinor,
    };
  }
  return {
    ...base,
    label: "Renewal unavailable",
    detail: "Contact support to confirm subscription and payment status.",
  };
}
