import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { AppShell } from "@/components/layout/app-shell";
import {
  ClinicAccessDeniedError,
  ClinicRoleDeniedError,
} from "@/features/auth/lib/authorization";
import { requireClinicRole } from "@/features/auth/lib/server-auth";
import { getSubscriptionPaymentHistory } from "@/features/billing/lib/subscription-payment-repository";
import {
  billingHistoryFilter,
  billingHistoryPage,
} from "@/features/billing/lib/subscription-payment-record";

export const dynamic = "force-dynamic";

const filters = [
  ["ALL", "All payments"],
  ["SUCCEEDED", "Successful"],
  ["FAILED", "Failed"],
  ["REFUNDED", "Refunded"],
] as const;

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

function formatPaymentDate(date: Date) {
  return dateFormat.format(date) + " IST";
}

export default async function SubscriptionPaymentHistory({
  params,
  searchParams,
}: {
  params: Promise<{ clinicId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parsed = z
    .string()
    .uuid()
    .safeParse((await params).clinicId);
  if (!parsed.success) notFound();
  let membership;
  try {
    membership = await requireClinicRole(parsed.data, ["OWNER"], {
      allowUnpaid: true,
      allowSuspended: true,
    });
  } catch (error) {
    if (
      error instanceof ClinicAccessDeniedError ||
      error instanceof ClinicRoleDeniedError
    )
      notFound();
    throw error;
  }
  const query = await searchParams;
  const filter = billingHistoryFilter(query.status);
  const data = await getSubscriptionPaymentHistory(
    membership.clinicId,
    filter,
    billingHistoryPage(query.page),
  );
  const base = `/clinic/${membership.clinicId}/billing`;
  const historyUrl = (status: string, page: number) =>
    `${base}/history?status=${status}&page=${page}`;

  return (
    <AppShell
      activeSection="billing"
      clinicId={membership.clinicId}
      allowUnpaid
    >
      <div className="mx-auto max-w-6xl space-y-5">
        <Link className="text-sm text-teal-800" href={base}>
          Back to billing
        </Link>
        <h1 className="text-2xl font-semibold text-slate-900">
          Subscription payment history
        </h1>
        <p className="text-sm text-slate-600">
          Recorded payments across this clinic&apos;s subscriptions. These are
          not patient invoices or live provider statements.
        </p>
        <nav aria-label="Payment status" className="flex flex-wrap gap-2">
          {filters.map(([value, label]) => (
            <Link
              key={value}
              aria-current={filter === value ? "page" : undefined}
              href={historyUrl(value, 1)}
              className={
                filter === value
                  ? "rounded-md bg-teal-800 px-3 py-2 text-sm text-white"
                  : "rounded-md border border-slate-300 px-3 py-2 text-sm"
              }
            >
              {label}
            </Link>
          ))}
        </nav>
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-600">
            {data.count} recorded transactions
          </p>
          {data.records.length === 0 ? (
            <p className="py-6 text-sm text-slate-600">
              No matching subscription payments.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200">
              {data.records.map((payment) => (
                <li
                  key={payment.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-4"
                >
                  <div className="min-w-0">
                    <p className="font-medium capitalize">
                      {payment.status.toLowerCase()}
                    </p>
                    <p className="text-sm text-slate-600">
                      {formatPaymentDate(payment.paidAt ?? payment.createdAt)}
                    </p>
                    <p className="break-all text-xs text-slate-500">
                      {payment.providerPaymentId}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <strong>
                      {new Intl.NumberFormat("en-IN", {
                        style: "currency",
                        currency: payment.currency,
                      }).format(payment.amountMinor / 100)}
                    </strong>
                    {payment.status === "SUCCEEDED" &&
                      payment.paidAt &&
                      payment.currency === "INR" &&
                      payment.amountMinor > 0 && (
                        <a
                          className="text-sm font-medium text-teal-800 underline"
                          href={`${base}/history/${payment.id}/record`}
                        >
                          Download PDF payment record
                        </a>
                      )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <nav
          aria-label="History pagination"
          className="flex items-center justify-between gap-3 text-sm"
        >
          {data.currentPage > 1 ? (
            <Link href={historyUrl(filter, data.currentPage - 1)}>
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span>
            Page {data.currentPage} of {data.pageCount}
          </span>
          {data.currentPage < data.pageCount ? (
            <Link href={historyUrl(filter, data.currentPage + 1)}>Next</Link>
          ) : (
            <span />
          )}
        </nav>
      </div>
    </AppShell>
  );
}
