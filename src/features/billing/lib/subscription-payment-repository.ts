import "server-only";

import { prisma } from "@/lib/db/prisma";
import { type BillingHistoryFilter } from "./subscription-payment-record";

export const BILLING_HISTORY_PAGE_SIZE = 20;

export async function getSubscriptionPaymentHistory(
  clinicId: string,
  filter: BillingHistoryFilter,
  page: number,
) {
  const where = {
    clinicId,
    ...(filter === "ALL" ? {} : { status: filter }),
  };
  const count = await prisma.billingPayment.count({ where });
  const pageCount = Math.max(1, Math.ceil(count / BILLING_HISTORY_PAGE_SIZE));
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const records = await prisma.billingPayment.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (currentPage - 1) * BILLING_HISTORY_PAGE_SIZE,
    take: BILLING_HISTORY_PAGE_SIZE,
    select: {
      id: true,
      providerPaymentId: true,
      amountMinor: true,
      currency: true,
      status: true,
      paidAt: true,
      createdAt: true,
    },
  });
  return { records, count, pageCount, currentPage };
}

export async function getSubscriptionPaymentRecord(
  clinicId: string,
  paymentId: string,
) {
  return prisma.billingPayment.findFirst({
    where: {
      id: paymentId,
      clinicId,
      status: "SUCCEEDED",
      paidAt: { not: null },
    },
    select: {
      providerPaymentId: true,
      amountMinor: true,
      currency: true,
      status: true,
      paidAt: true,
    },
  });
}
