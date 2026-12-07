const DAY = 86_400_000;
export const TRIAL_DURATION = 7 * DAY;

type TrialWindow = {
  status: string;
  trialStartedAt?: Date | null;
  trialEndsAt: Date | null;
  providerSubscriptionId?: string | null;
};

export function remainingTrialDays(trial: TrialWindow, now = new Date()) {
  if (
    trial.status !== "TRIALING" ||
    trial.providerSubscriptionId !== null ||
    !trial.trialStartedAt ||
    !trial.trialEndsAt
  )
    return 0;
  const start = trial.trialStartedAt.getTime();
  const end = trial.trialEndsAt.getTime();
  if (end - start !== TRIAL_DURATION || now.getTime() < start) return 0;
  return Math.max(0, Math.ceil((end - now.getTime()) / DAY));
}

export function shouldCancelTrialImmediately(subscription: {
  trialEndsAt: Date | null;
  payments: readonly { id: string }[];
}): boolean {
  return (
    subscription.trialEndsAt !== null && subscription.payments.length === 0
  );
}
