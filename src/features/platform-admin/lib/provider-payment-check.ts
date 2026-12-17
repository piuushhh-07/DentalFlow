import type { PrismaClient } from "@prisma/client";
import { z } from "zod";

import { isStagingBillingTarget } from "../../billing/lib/staging-webhook-target";
import { receiptWindow } from "./recorded-receipts";

const limit = 5;

export function providerCheckEnabled(env: Record<string, string | undefined>) {
  return (
    env.DENTALFLOW_PLATFORM_PROVIDER_CHECK_ENABLED === "true" &&
    isStagingBillingTarget(env)
  );
}

type StoredPayment = {
  providerPaymentId: string;
  providerInvoiceId: string | null;
  amountMinor: number;
  currency: string;
};

const providerPaymentSchema = z.object({
  id: z.string(),
  entity: z.literal("payment"),
  amount: z.number().int().nonnegative(),
  currency: z.string(),
  invoice_id: z.string().nullable(),
  status: z.enum(["created", "authorized", "captured", "refunded", "failed"]),
  captured: z.boolean(),
  amount_refunded: z.number().int().nonnegative(),
});

export function compareProviderPayment(row: StoredPayment, value: unknown) {
  const parsed = providerPaymentSchema.safeParse(value);
  if (!parsed.success) return "unavailable";
  const payment = parsed.data;
  if (
    payment.id !== row.providerPaymentId ||
    payment.amount !== row.amountMinor ||
    payment.currency !== row.currency ||
    payment.invoice_id !== row.providerInvoiceId ||
    !payment.captured ||
    payment.status !== "captured" ||
    payment.amount_refunded !== 0
  ) {
    return "discrepancy";
  }
  return "matched";
}

export async function readProviderPaymentCheck(
  db: Pick<PrismaClient, "$queryRaw">,
  fetchPayment: (id: string) => Promise<unknown>,
  asOf = new Date(),
) {
  const { start, end } = receiptWindow(asOf);
  const rows = await db.$queryRaw<StoredPayment[]>`
    SELECT "providerPaymentId", "providerInvoiceId", "amountMinor", currency
    FROM public.billing_payments
    WHERE status = 'SUCCEEDED'
      AND currency = 'INR'
      AND "amountMinor" > 0
      AND "paidAt" >= ${start}
      AND "paidAt" < ${end}
    ORDER BY "paidAt" DESC, id DESC
    LIMIT ${limit + 1}
  `;
  const seen = new Set<string>();
  const outcomes = await Promise.all(
    rows.slice(0, limit).map(async (row) => {
      if (seen.has(row.providerPaymentId)) return "discrepancy";
      seen.add(row.providerPaymentId);
      if (!/^pay_[A-Za-z0-9]+$/.test(row.providerPaymentId)) {
        return "unavailable";
      }
      try {
        return compareProviderPayment(
          row,
          await fetchPayment(row.providerPaymentId),
        );
      } catch {
        return "unavailable";
      }
    }),
  );
  return {
    sampled: outcomes.length,
    matched: outcomes.filter((value) => value === "matched").length,
    discrepancies: outcomes.filter((value) => value === "discrepancy").length,
    unavailable: outcomes.filter((value) => value === "unavailable").length,
    truncated: rows.length > limit,
  };
}
