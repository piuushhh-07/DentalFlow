import type { VendorBillStatus } from "@prisma/client";

export type VendorBillPaymentDecision =
  "ACCEPT" | "DUPLICATE" | "VOID" | "OVERPAYMENT";

export function getVendorBillStatus(
  totalMinor: number,
  paidMinor: number,
): VendorBillStatus {
  if (paidMinor <= 0) return "OPEN";
  if (paidMinor < totalMinor) return "PARTIALLY_PAID";
  return "PAID";
}

export function evaluateVendorBillPayment({
  isDuplicate,
  isVoid,
  totalMinor,
  paidMinor,
  paymentMinor,
}: {
  isDuplicate: boolean;
  isVoid: boolean;
  totalMinor: number;
  paidMinor: number;
  paymentMinor: number;
}): VendorBillPaymentDecision {
  if (isDuplicate) return "DUPLICATE";
  if (isVoid) return "VOID";
  if (paidMinor + paymentMinor > totalMinor) return "OVERPAYMENT";
  return "ACCEPT";
}

export function isSameVendorBillPaymentRequest(
  existing: {
    billId: string;
    amount: { toString(): string };
    paymentMethod: string;
    paidAt: Date;
    reference: string | null;
    notes: string | null;
  },
  requested: {
    billId: string;
    amountMinor: number;
    paymentMethod: string;
    paidAtTimestamp: number;
    reference: string | null;
    notes: string | null;
  },
): boolean {
  return (
    existing.billId === requested.billId &&
    Math.round(Number(existing.amount.toString()) * 100) ===
      requested.amountMinor &&
    existing.paymentMethod === requested.paymentMethod &&
    existing.paidAt.getTime() === requested.paidAtTimestamp &&
    existing.reference === requested.reference &&
    existing.notes === requested.notes
  );
}
