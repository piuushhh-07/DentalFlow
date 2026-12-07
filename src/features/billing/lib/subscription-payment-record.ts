export type BillingHistoryFilter = "ALL" | "SUCCEEDED" | "FAILED" | "REFUNDED";

export function billingHistoryFilter(value: unknown): BillingHistoryFilter {
  return value === "SUCCEEDED" || value === "FAILED" || value === "REFUNDED"
    ? value
    : "ALL";
}

export function billingHistoryPage(value: unknown): number {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) ? page : 1;
}

export function subscriptionPaymentRecord(payment: {
  providerPaymentId: string;
  amountMinor: number;
  currency: string;
  status: string;
  paidAt: Date | null;
}): string {
  if (
    payment.status !== "SUCCEEDED" ||
    !payment.paidAt ||
    !Number.isFinite(+payment.paidAt) ||
    !Number.isSafeInteger(payment.amountMinor) ||
    payment.amountMinor <= 0 ||
    payment.currency !== "INR" ||
    !/^pay_[a-zA-Z0-9_]+$/.test(payment.providerPaymentId)
  ) {
    throw new Error("Payment record is unavailable.");
  }
  return [
    "DentalFlow subscription payment record",
    "Not a tax invoice or proof of tax credit.",
    "Payment reference: " + payment.providerPaymentId,
    "Recorded status: Succeeded",
    "Amount recorded: INR " + (payment.amountMinor / 100).toFixed(2),
    "Payment date (UTC): " + payment.paidAt.toISOString(),
    "This record reflects the stored payment, not a live refund or tax statement.",
    "",
  ].join("\n");
}
