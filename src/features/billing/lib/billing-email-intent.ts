import type { BillingReminderData } from "./billing-reminder";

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
