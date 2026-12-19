import type { Metadata } from "next";
import Link from "next/link";

import { loadPlatformOverview } from "@/features/platform-admin/lib/overview-loader";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Platform operations",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const format = new Intl.NumberFormat("en-IN");
const signedChange = new Intl.NumberFormat("en-IN", {
  signDisplay: "exceptZero",
});
const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

const statusLabels: Record<string, string> = {
  ACTIVE: "Active",
  TRIALING: "Trialing",
  CHECKOUT_PENDING: "Checkout pending",
  PAST_DUE: "Past due",
  GRACE_PERIOD: "Grace period",
  CANCEL_AT_PERIOD_END: "Cancellation scheduled",
  PAUSED: "Paused",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
  FAILED: "Failed",
  NO_SUBSCRIPTION: "No subscription",
};

const backlogLabels: Record<string, string> = {
  FAILED: "Failed events",
  PENDING_OVERDUE: "Overdue pending events",
  PROCESSING_STALE: "Stale processing leases",
  PROCESSING_MISSING_LEASE: "Processing without lease",
};

export default async function PlatformAdminPage() {
  const overview = await loadPlatformOverview();
  const { counts, navigation, webhookBacklog, notificationHealth } = overview;
  const cards = [
    {
      label: "Registered clinics",
      value: overview.total,
      detail: "All retained clinic accounts",
    },
    {
      label: "Recorded active",
      value: counts.ACTIVE,
      detail: "Latest subscription status",
    },
    {
      label: "Recorded trials",
      value: counts.TRIALING,
      detail: "Latest trial status",
    },
    {
      label: "No subscription",
      value: counts.NO_SUBSCRIPTION,
      detail: "No stored subscription record",
    },
  ];
  const unresolved = webhookBacklog
    ? Object.values(webhookBacklog).reduce((sum, count) => sum + count, 0)
    : null;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-10">
        <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-slate-200 bg-white p-4 lg:self-start">
            <p className="px-3 text-xs font-semibold uppercase tracking-widest text-teal-700">
              Platform operations
            </p>
            <nav
              aria-label="Platform navigation"
              className="mt-4 flex flex-wrap gap-2 lg:flex-col"
            >
              <Link
                aria-current="page"
                className="flex min-h-11 items-center rounded-lg bg-slate-900 px-3 text-sm font-medium text-white focus-visible:ring-2"
                href="/platform-admin"
              >
                Overview
              </Link>
              {navigation.map((item) => (
                <Link
                  key={item.href}
                  className="flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:ring-2"
                  href={item.href}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
            <div className="mt-5 border-t border-slate-100 pt-4">
              <p className="px-3 text-xs leading-5 text-slate-500">
                Verified operator session. MFA required. Each destination
                enforces its own permissions.
              </p>
              <Link
                className="mt-2 inline-flex min-h-11 items-center px-3 text-sm font-medium text-teal-800 underline"
                href="/"
              >
                Return to workspace
              </Link>
            </div>
          </aside>
          <div className="min-w-0 space-y-6">
            <header className="rounded-2xl bg-slate-950 p-6 text-white sm:p-8">
              <p className="text-xs font-semibold uppercase tracking-widest text-teal-300">
                DentalFlow · Operations
              </p>
              <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
                Platform overview
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-slate-300">
                Review clinic activity, subscription records and billing
                operations from one secure workspace.
              </p>
              <p className="mt-5 text-xs text-slate-300">
                Report requested {dateFormat.format(overview.asOf)} IST
              </p>
            </header>
            <section
              aria-label="Platform metrics"
              className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
            >
              {cards.map((card) => (
                <article
                  className="rounded-xl border border-slate-200 bg-white p-4"
                  key={card.label}
                >
                  <h2 className="text-sm font-medium text-slate-600">
                    {card.label}
                  </h2>
                  <p className="mt-3 break-words text-3xl font-semibold tabular-nums">
                    {format.format(card.value)}
                  </p>
                  <p className="mt-2 text-xs leading-5 text-slate-500">
                    {card.detail}
                  </p>
                </article>
              ))}
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-lg font-semibold">Clinic registrations</h2>
              <p className="mt-2 text-sm leading-6 text-slate-700">
                <strong>{format.format(overview.registrations.current)}</strong>{" "}
                in the last 30 complete days (IST), compared with{" "}
                <strong>{format.format(overview.registrations.prior)}</strong>{" "}
                in the previous 30 days. Change of{" "}
                <strong>
                  {signedChange.format(overview.registrations.change)}
                </strong>{" "}
                registrations.
              </p>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                Includes retained accounts across all subscription statuses,
                including demo clinics. Deleted accounts are excluded.
              </p>
            </section>
            <div className="grid gap-5 xl:grid-cols-2">
              <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="text-lg font-semibold">Subscription mix</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Latest stored status for each clinic. Not verified paid access
                  or revenue; demonstration clinics may be included.
                </p>
                <dl className="mt-4 space-y-3">
                  {Object.entries(counts).map(([status, count]) => (
                    <div key={status}>
                      <div className="flex justify-between gap-3 text-sm">
                        <dt>{statusLabels[status] ?? status}</dt>
                        <dd className="font-semibold tabular-nums">
                          {format.format(count)}
                        </dd>
                      </div>
                      <div
                        aria-hidden="true"
                        className="mt-1 h-1.5 rounded-full bg-slate-100"
                      >
                        <div
                          className="h-full rounded-full bg-teal-700"
                          style={{
                            width:
                              overview.total > 0
                                ? (count / overview.total) * 100 + "%"
                                : "0%",
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </dl>
              </section>
              <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="text-lg font-semibold">Billing operations</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Stored failures and unresolved processing events. Not a live
                  provider health check or alert.
                </p>
                {webhookBacklog && unresolved !== null ? (
                  <>
                    <div className="mt-4 rounded-xl bg-slate-50 p-4">
                      <p className="text-sm text-slate-600">
                        Unresolved backlog records
                      </p>
                      <p className="mt-2 text-3xl font-semibold tabular-nums">
                        {format.format(unresolved)}
                      </p>
                    </div>
                    <dl className="mt-3 divide-y divide-slate-100">
                      {Object.entries(webhookBacklog).map(([status, count]) => (
                        <div
                          key={status}
                          className="flex justify-between gap-3 py-3 text-sm"
                        >
                          <dt>{backlogLabels[status] ?? status}</dt>
                          <dd className="font-semibold tabular-nums">
                            {format.format(count)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </>
                ) : (
                  <p role="alert" className="mt-4 text-sm text-amber-800">
                    Backlog unavailable. Do not assume there are no failures.
                  </p>
                )}
              </section>
            </div>
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-lg font-semibold">
                Billing notification operations
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Stored scan progress and delivery records. Workers remain
                staging-only; this report does not prove a schedule is running
                or that email reached an inbox.
              </p>
              {notificationHealth ? (
                <>
                  <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div>
                      <dt className="text-sm text-slate-600">
                        Last completed scan
                      </dt>
                      <dd className="mt-1 font-semibold">
                        {notificationHealth.lastCompletedAt
                          ? dateFormat.format(
                              notificationHealth.lastCompletedAt,
                            )
                          : "Not recorded"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm text-slate-600">
                        Last checkpoint update
                      </dt>
                      <dd className="mt-1 font-semibold">
                        {notificationHealth.checkpointUpdatedAt
                          ? dateFormat.format(
                              notificationHealth.checkpointUpdatedAt,
                            )
                          : "Not recorded"}
                      </dd>
                    </div>
                  </dl>
                  <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {[
                      {
                        label: "Due pending or retry",
                        value: notificationHealth.due,
                      },
                      {
                        label: "Expired or missing leases",
                        value: notificationHealth.expired,
                      },
                      {
                        label: "Uncertain delivery",
                        value: notificationHealth.uncertain,
                      },
                      {
                        label: "Terminal failures",
                        value: notificationHealth.dead,
                      },
                    ].map(({ label, value }) => (
                      <div key={label} className="rounded-xl bg-slate-50 p-4">
                        <dt className="text-sm text-slate-600">{label}</dt>
                        <dd className="mt-2 text-2xl font-semibold tabular-nums">
                          {format.format(value)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : (
                <p role="alert" className="mt-4 text-sm text-amber-800">
                  Notification records unavailable. Do not assume the queue is
                  clear.
                </p>
              )}
            </section>
            {navigation.length > 0 && (
              <section aria-label="Available workspaces">
                <h2 className="text-lg font-semibold">Manage your platform</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {navigation.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="rounded-xl border border-slate-200 bg-white p-5 hover:border-teal-700 focus-visible:ring-2"
                    >
                      <span className="font-semibold text-teal-900">
                        {item.label}
                      </span>
                      <p className="mt-2 text-sm leading-6 text-slate-600">
                        {item.description}
                      </p>
                    </Link>
                  ))}
                </div>
              </section>
            )}
            <p className="text-xs leading-5 text-slate-500">
              Read-only overview. Revenue reconciliation, account actions and
              clinical records are not available here.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
