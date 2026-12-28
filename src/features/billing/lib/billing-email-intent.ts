import { remainingTrialDays } from "./trial-window";
import { billingReminder, type BillingReminderData } from "./billing-reminder";

type NotificationIntent = Readonly<{
  key: string;
  subject: string;
  text: string;
}>;

type Scope = Readonly<{
  clinicId: string;
  subscriptionId: string;
}>;

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function validScope(scope: Scope) {
  return uuid.test(scope.clinicId) && uuid.test(scope.subscriptionId);
}

function notification(
  scope: Scope,
  kind: string,
  occurrence: string,
  subject: string,
  lines: string[],
): NotificationIntent {
  return {
    key: [
      "billing-v1",
      scope.clinicId.toLowerCase(),
      scope.subscriptionId.toLowerCase(),
      kind,
      occurrence,
    ].join(":"),
    subject: "DentalFlow | " + subject,
    text: [
      subject,
      "",
      ...lines,
      "",
      "Open DentalFlow directly and select Billing for your clinic.",
      "",
      "DentalFlow never asks for your password or payment OTP by email.",
    ].join("\n"),
  };
}

function validDate(date: Date | null): date is Date {
  return date !== null && Number.isFinite(+date);
}

function amountText(amountMinor: number | null, currency: string) {
  return amountMinor !== null &&
    Number.isSafeInteger(amountMinor) &&
    amountMinor > 0 &&
    currency === "INR"
    ? "INR " + (amountMinor / 100).toFixed(2)
    : null;
}

export function reminderEmailIntent(
  scope: Scope,
  reminder: BillingReminderData,
  now: Date,
): NotificationIntent | null {
  if (!validScope(scope) || !validDate(reminder.date)) return null;
  const date = reminder.date;
  const time = +date - +now;
  if (reminder.kind !== "RECOVERY" && (time <= 0 || time > 259200000)) {
    return null;
  }
  const amount = amountText(reminder.amountMinor, reminder.currency);
  const dateLine = "Recorded date (UTC): " + date.toISOString();
  switch (reminder.kind) {
    case "FIRST_CHARGE":
    case "RENEWAL":
      if (!amount) return null;
      return notification(
        scope,
        reminder.kind,
        date.toISOString(),
        reminder.kind === "FIRST_CHARGE"
          ? "Upcoming first subscription charge"
          : "Expected subscription renewal",
        [
          dateLine,
          "Recorded amount: " + amount,
          "Timing and collection are subject to provider confirmation.",
          "Review your subscription before the scheduled payment.",
        ],
      );
    case "TRIAL_END":
      return notification(
        scope,
        reminder.kind,
        date.toISOString(),
        "Your free trial is ending",
        [
          dateLine,
          "No automatic charge is scheduled by this trial.",
          "Choose a paid plan to continue access.",
        ],
      );
    case "RECOVERY":
      return notification(
        scope,
        reminder.kind,
        date.toISOString(),
        "Subscription payment needs attention",
        [
          "Recorded grace deadline (UTC): " + date.toISOString(),
          "Review billing or contact support.",
          "A retry date and continued access are not guaranteed.",
        ],
      );
    case "CANCELLATION":
      return notification(
        scope,
        reminder.kind,
        date.toISOString(),
        "Your subscription period is ending",
        [dateLine, "Cancellation is scheduled. Review billing and access."],
      );
  }
}

export function paymentEmailIntent(
  scope: Scope,
  payment: {
    id: string;
    clinicId: string;
    subscriptionId: string;
    status: string;
    amountMinor: number;
    currency: string;
    paidAt: Date | null;
  },
): NotificationIntent | null {
  if (
    !validScope(scope) ||
    !uuid.test(payment.id) ||
    payment.clinicId !== scope.clinicId ||
    payment.subscriptionId !== scope.subscriptionId
  ) {
    return null;
  }
  const amount = amountText(payment.amountMinor, payment.currency);
  if (!amount) return null;
  if (payment.status === "SUCCEEDED" && validDate(payment.paidAt)) {
    return notification(
      scope,
      "PAYMENT_SUCCEEDED",
      payment.id,
      "Subscription payment recorded",
      [
        "Recorded amount: " + amount,
        "Payment date (UTC): " + payment.paidAt.toISOString(),
        "Download your payment record from billing history.",
      ],
    );
  }
  if (payment.status === "FAILED") {
    return notification(
      scope,
      "PAYMENT_FAILED",
      payment.id,
      "Subscription payment failed",
      [
        "Recorded attempted amount: " + amount,
        "Review billing for recovery options.",
        "Do not share payment credentials by email.",
      ],
    );
  }
  return null;
}

export function cancellationEmailIntent(
  scope: Scope,
  status: string,
  cancelledAt: Date | null,
): NotificationIntent | null {
  if (!validScope(scope) || status !== "CANCELLED" || !validDate(cancelledAt)) {
    return null;
  }
  return notification(
    scope,
    "CANCELLED",
    cancelledAt.toISOString(),
    "Subscription cancellation recorded",
    [
      "Recorded cancellation (UTC): " + cancelledAt.toISOString(),
      "Clinical records are retained. Review billing to restore access.",
    ],
  );
}

// Rebuild the same occurrence at scan and delivery. A late poll can only
// produce the current stage, never a backlog of superseded reminders.
export function subscriptionEmailIntent(
  scope: Scope,
  subscription: Parameters<typeof billingReminder>[0],
  now: Date,
  timeZone = "UTC",
) {
  if (!validScope(scope) || !validDate(now)) return null;
  const reminder = billingReminder(subscription, now);
  if (
    !["TRIALING", "EXPIRED"].includes(subscription.status) ||
    subscription.cancelAtPeriodEnd
  ) {
    return reminder ? reminderEmailIntent(scope, reminder, now) : null;
  }
  const { trialStartedAt: start, trialEndsAt: end } = subscription;
  if (
    !validDate(start) ||
    !validDate(end) ||
    +start > +now ||
    subscription.payments.some((payment) => payment.status === "SUCCEEDED") ||
    !remainingTrialDays({ ...subscription, status: "TRIALING" }, start)
  )
    return null;

  const day = 86_400_000;
  const left = +end - +now;
  const dateLine = "Trial deadline: " + localDeadline(end, timeZone);
  if (left <= 0) {
    return left > -day
      ? notification(
          scope,
          "TRIAL_EXPIRED",
          end.toISOString(),
          "Your free trial has ended",
          [
            dateLine,
            "Review subscription status in Billing before taking any payment action.",
          ],
        )
      : null;
  }
  if (subscription.status !== "TRIALING") return null;
  if (+now - +start < day) {
    return notification(
      scope,
      "TRIAL_WELCOME",
      start.toISOString(),
      "Welcome to your DentalFlow trial",
      [
        dateLine,
        subscription.providerSubscriptionId
          ? "Review your scheduled first charge and cancellation options in Billing."
          : "No automatic charge is scheduled by this trial.",
      ],
    );
  }
  if (!reminder) return null;
  const intent = reminderEmailIntent(scope, reminder, now);
  if (!intent) return null;
  const lastDay = left <= day;
  // Preserve the existing three-day key for already queued or sent notices.
  const title = lastDay
    ? "24 hours or less remaining"
    : "3 days or less remaining";
  return {
    ...intent,
    key: lastDay
      ? intent.key.replace(
          ":" + reminder.kind + ":",
          ":" + reminder.kind + "_24H:",
        )
      : intent.key,
    subject: intent.subject + " · " + title,
    text: title + "\n" + dateLine + "\n" + intent.text,
  };
}

function localDeadline(end: Date, timeZone: string) {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "long",
      timeZone,
    }).format(end);
  } catch {
    return end.toISOString();
  }
}
