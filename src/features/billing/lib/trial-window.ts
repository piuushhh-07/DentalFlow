const DAY = 86_400_000;
export const TRIAL_DURATION = 7 * DAY;
export const TRIAL_AUTHORIZATION_WINDOW = 15 * 60 * 1000;

type TrialWindow = {
  status: string;
  trialStartedAt?: Date | null;
  trialEndsAt: Date | null;
  providerSubscriptionId?: string | null;
  checkoutExpiresAt?: Date | null;
  providerCheckoutAttemptedAt?: Date | null;
};

export function hasScheduledProviderTrial(trial: TrialWindow): boolean {
  return Boolean(
    trial.providerSubscriptionId &&
    trial.checkoutExpiresAt &&
    trial.trialEndsAt &&
    +trial.trialEndsAt - +trial.checkoutExpiresAt === TRIAL_DURATION,
  );
}

export function isTrialAuthorizationTime(
  trial: TrialWindow,
  authorizedAt: Date,
): boolean {
  if (
    !hasScheduledProviderTrial(trial) ||
    !trial.checkoutExpiresAt ||
    !trial.providerCheckoutAttemptedAt
  )
    return false;
  const deadline = +trial.checkoutExpiresAt;
  const earliest = Math.floor(+trial.providerCheckoutAttemptedAt / 1000) * 1000;
  return (
    +authorizedAt >= earliest &&
    +authorizedAt <= deadline &&
    deadline - +authorizedAt <= TRIAL_AUTHORIZATION_WINDOW
  );
}

export function canConfirmTrialAuthorization(
  trial: TrialWindow,
  event: {
    eventType: string;
    providerStatus: string;
    eventCreatedAt: Date;
  },
  providerPlanId: string | null,
  expectedPlanId: string | null,
): boolean {
  return (
    trial.status === "CHECKOUT_PENDING" &&
    trial.trialStartedAt === null &&
    event.eventType === "subscription.authenticated" &&
    event.providerStatus === "authenticated" &&
    expectedPlanId !== null &&
    providerPlanId === expectedPlanId &&
    isTrialAuthorizationTime(trial, event.eventCreatedAt)
  );
}

export function remainingTrialDays(trial: TrialWindow, now = new Date()) {
  if (
    trial.status !== "TRIALING" ||
    !trial.trialStartedAt ||
    !trial.trialEndsAt
  )
    return 0;
  const start = trial.trialStartedAt.getTime();
  const end = trial.trialEndsAt.getTime();
  if (now.getTime() < start) return 0;
  if (trial.providerSubscriptionId === null) {
    if (end - start !== TRIAL_DURATION) return 0;
  } else if (!isTrialAuthorizationTime(trial, trial.trialStartedAt)) {
    return 0;
  }
  return Math.min(7, Math.max(0, Math.ceil((end - now.getTime()) / DAY)));
}

export function shouldCancelTrialImmediately(subscription: {
  trialEndsAt: Date | null;
  payments: readonly { id: string }[];
}): boolean {
  return (
    subscription.trialEndsAt !== null && subscription.payments.length === 0
  );
}

export function trialDashboardNotice(trial: TrialWindow, now = new Date()) {
  const days = remainingTrialDays(trial, now);
  if (days === 0) return null;
  const minutes = Math.floor((+trial.trialEndsAt! - +now) / 60000);
  return {
    days,
    remaining:
      minutes === 0
        ? "Less than one minute"
        : `${Math.floor(minutes / 60)}h ${minutes % 60}m`,
    endsAt: trial.trialEndsAt!.toISOString(),
    scheduled: hasScheduledProviderTrial(trial),
    detail: hasScheduledProviderTrial(trial)
      ? "Your subscription charge is scheduled after the trial. Review billing to cancel before the first charge."
      : "No automatic subscription charge is scheduled by this trial.",
  };
}

export function formatTrialDeadline(iso: string, timeZone = "UTC") {
  try {
    return new Date(iso).toLocaleString("en-GB", {
      timeZone,
      dateStyle: "medium",
      timeStyle: "long",
    });
  } catch {
    return iso;
  }
}
