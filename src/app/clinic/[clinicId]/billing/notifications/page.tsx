import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { AppShell } from "@/components/layout/app-shell";
import {
  ClinicAccessDeniedError,
  ClinicRoleDeniedError,
} from "@/features/auth/lib/authorization";
import { TrialEmailPreference } from "@/features/billing/components/trial-email-preference";
import {
  getAuthenticatedUser,
  requireClinicRole,
} from "@/features/auth/lib/server-auth";
import {
  getBillingNotificationHistory,
  notificationFilter,
  notificationLabels,
  notificationStatuses,
} from "@/features/billing/lib/billing-notification-history";
import { billingHistoryPage } from "@/features/billing/lib/subscription-payment-record";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export default async function BillingNotificationHistory({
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
  const user = await getAuthenticatedUser();
  const query = await searchParams;
  const filter = notificationFilter(query.status);
  const data = await getBillingNotificationHistory(
    prisma,
    membership.clinicId,
    membership.userId,
    filter,
    billingHistoryPage(query.page),
  );
  const base = `/clinic/${membership.clinicId}/billing`;
  const url = (status: string, page: number) =>
    `${base}/notifications?status=${status}&page=${page}`;

  return (
    <AppShell
      activeSection="billing"
      clinicId={membership.clinicId}
      allowUnpaid
    >
      <div className="mx-auto max-w-6xl space-y-5">
        <Link className="text-sm font-medium text-teal-800" href={base}>
          Back to billing
        </Link>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Billing notifications
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Your subscription email history for this clinic. Provider acceptance
            does not confirm inbox delivery. This is not a patient messaging
            log.
          </p>
        </div>
        <TrialEmailPreference
          userId={membership.userId}
          enabled={user.user_metadata?.dentalflow_trial_emails === true}
        />
        {!data.available ? (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm">
            Notification history is not available in this environment yet.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                ["Total", data.total],
                ["Provider accepted", data.counts.SENT],
                [
                  "Queued",
                  data.counts.PENDING +
                    data.counts.PROCESSING +
                    data.counts.RETRY,
                ],
                ["Needs attention", data.counts.UNCERTAIN + data.counts.DEAD],
              ].map(([label, count]) => (
                <div
                  key={label}
                  className="rounded-xl border border-slate-200 bg-white p-4"
                >
                  <p className="text-xs font-medium text-slate-600">{label}</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
                    {count}
                  </p>
                </div>
              ))}
            </div>
            <nav
              aria-label="Notification status"
              className="flex flex-wrap gap-2"
            >
              {(["ALL", ...notificationStatuses] as const).map((status) => (
                <Link
                  key={status}
                  href={url(status, 1)}
                  aria-current={filter === status ? "page" : undefined}
                  className={
                    filter === status
                      ? "rounded-md bg-teal-800 px-3 py-2 text-sm text-white"
                      : "rounded-md border border-slate-300 px-3 py-2 text-sm"
                  }
                >
                  {status === "ALL" ? "All" : notificationLabels[status]}
                </Link>
              ))}
            </nav>
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-sm text-slate-600">
                {data.count} matching notifications
              </p>
              {data.records.length === 0 ? (
                <p className="py-8 text-sm text-slate-600">
                  No matching notification records.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {data.records.map((record) => (
                    <li
                      key={record.id}
                      className="flex flex-wrap items-start justify-between gap-3 py-4"
                    >
                      <div>
                        <p className="font-medium text-slate-900">
                          {record.category}
                        </p>
                        <p className="text-xs text-slate-600">
                          Queued {dateFormat.format(record.createdAt)} IST
                        </p>
                        <p className="text-xs text-slate-600">
                          Updated {dateFormat.format(record.updatedAt)} IST
                        </p>
                      </div>
                      <div className="text-sm">
                        <p className="font-medium text-slate-800">
                          {notificationLabels[record.status]}
                        </p>
                        <p className="text-xs text-slate-600">
                          Attempts: {record.attemptCount} / 5
                        </p>
                        {record.sentAt && (
                          <p className="text-xs text-slate-600">
                            Accepted {dateFormat.format(record.sentAt)} IST
                          </p>
                        )}
                        {record.status === "RETRY" && (
                          <p className="text-xs text-slate-600">
                            Eligible {dateFormat.format(record.nextAttemptAt)}{" "}
                            IST
                          </p>
                        )}
                        {record.status === "UNCERTAIN" && (
                          <p className="text-xs text-slate-600">
                            Contact support for review.
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <nav
              aria-label="Notification pagination"
              className="flex items-center justify-between gap-3 text-sm"
            >
              {data.currentPage > 1 ? (
                <Link href={url(filter, data.currentPage - 1)}>Previous</Link>
              ) : (
                <span />
              )}
              <span>
                Page {data.currentPage} of {data.pageCount}
              </span>
              {data.currentPage < data.pageCount ? (
                <Link href={url(filter, data.currentPage + 1)}>Next</Link>
              ) : (
                <span />
              )}
            </nav>
          </>
        )}
      </div>
    </AppShell>
  );
}
