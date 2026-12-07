import Link from "next/link";
import { type BillingReminderData } from "../lib/billing-reminder";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export function BillingReminder({
  reminder,
  billingHref,
}: {
  reminder: BillingReminderData;
  billingHref?: string;
}) {
  return (
    <aside
      aria-label="Subscription reminder"
      className="my-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950"
    >
      <h2 className="text-sm font-semibold">{reminder.title}</h2>
      <p className="mt-1 text-sm">{reminder.detail}</p>
      {reminder.date && (
        <p className="mt-2 text-sm font-medium">
          {dateFormat.format(reminder.date)} IST
        </p>
      )}
      {reminder.amountMinor !== null && (
        <p className="mt-1 text-sm font-semibold">
          {new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: reminder.currency,
          }).format(reminder.amountMinor / 100)}
        </p>
      )}
      {billingHref && (
        <Link
          href={billingHref}
          className="mt-3 inline-flex text-sm font-semibold underline"
        >
          Manage subscription
        </Link>
      )}
    </aside>
  );
}
