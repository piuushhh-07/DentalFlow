export type DentistPayoutState = "OPEN" | "PARTIALLY_PAID" | "PAID";

export function toMinorUnits(amount: string | number): number {
  const value = Number(amount);
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError("Amounts must be finite and non-negative.");
  }
  return Math.round(value * 100);
}

export function isPayoutOverpayment(
  totalMinor: number,
  paidMinor: number,
  nextPaymentMinor: number,
): boolean {
  return paidMinor + nextPaymentMinor > totalMinor;
}

export function getPayoutState(
  totalMinor: number,
  paidMinor: number,
): DentistPayoutState {
  if (paidMinor <= 0) return "OPEN";
  return paidMinor >= totalMinor ? "PAID" : "PARTIALLY_PAID";
}

export function isSamePayoutPaymentRequest(
  existing: {
    payoutId: string;
    amount: string | number | { toString(): string };
    paymentMethod: string;
    paidAt: Date;
    reference: string | null;
    notes: string | null;
  },
  requested: {
    payoutId: string;
    amount: string | number;
    paymentMethod: string;
    paidAt: string;
    reference: string | null;
    notes: string | null;
  },
): boolean {
  return (
    existing.payoutId === requested.payoutId &&
    toMinorUnits(existing.amount.toString()) ===
      toMinorUnits(requested.amount) &&
    existing.paymentMethod === requested.paymentMethod &&
    existing.paidAt.toISOString().slice(0, 10) === requested.paidAt &&
    (existing.reference ?? null) === requested.reference &&
    (existing.notes ?? null) === requested.notes
  );
}
