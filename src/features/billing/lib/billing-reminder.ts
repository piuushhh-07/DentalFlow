import { billingPaymentSummary } from "./billing-payment-summary";

type Subscription = Parameters<typeof billingPaymentSummary>[0];

export type BillingReminderData = Readonly<{
  kind: "TRIAL_END" | "FIRST_CHARGE" | "RENEWAL" | "RECOVERY" | "CANCELLATION";
  title: string;
  detail: string;
  date: Date | null;
  amountMinor: number | null;
  currency: string;
}>;

const REMINDER_WINDOW_MS = 3 * 86_400_000;

export function billingReminder(
  subscription: Subscription,
  now: Date,
): BillingReminderData | null {
  const summary = billingPaymentSummary(subscription, now);
  const withinWindow = (date: Date | null) =>
    date !== null && +date > +now && +date - +now <= REMINDER_WINDOW_MS;
  const { date, amountMinor, currency } = summary;
  if (["CANCELLED", "EXPIRED", "FAILED"].includes(subscription.status)) {
    return null;
  }
  if (
    subscription.cancelAtPeriodEnd ||
    subscription.status === "CANCEL_AT_PERIOD_END"
  ) {
    if (!withinWindow(date)) return null;
    return {
      kind: "CANCELLATION",
      title: "Your subscription period is ending",
      detail: "Cancellation is scheduled. Review your billing and access.",
      date,
      amountMinor: null,
      currency,
    };
  }
  if (
    subscription.status === "PAST_DUE" ||
    subscription.status === "GRACE_PERIOD"
  ) {
    return {
      kind: "RECOVERY",
      title: "Subscription payment needs attention",
      detail: summary.detail,
      date,
      amountMinor: null,
      currency,
    };
  }
  if (!withinWindow(date)) return null;
  if (subscription.status === "TRIALING") {
    const autoPay = amountMinor !== null;
    return {
      kind: autoPay ? "FIRST_CHARGE" : "TRIAL_END",
      title: autoPay
        ? "Your first AutoPay charge is approaching"
        : "Your free trial is ending",
      detail: autoPay
        ? "Review your authorized subscription before the scheduled charge."
        : "Choose a paid plan to continue. This trial has no automatic charge.",
      date,
      amountMinor,
      currency,
    };
  }
  if (subscription.status === "ACTIVE" && amountMinor !== null) {
    return {
      kind: "RENEWAL",
      title: "Your subscription renewal is approaching",
      detail: "Estimated from your current paid period. Verify in billing.",
      date,
      amountMinor,
      currency,
    };
  }
  return null;
}
