import type { Metadata } from "next";
import Link from "next/link";

import { loadPlatformOverview } from "@/features/platform-admin/lib/overview-loader";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Platform operations",
  robots: { index: false, follow: false },
};

const format = new Intl.NumberFormat("en-IN");

export default async function PlatformAdminPage() {
  const overview = await loadPlatformOverview();
  const { counts } = overview;
  const cards = [
    { label: "Registered clinics", value: overview.total },
    { label: "Recorded active status", value: counts.ACTIVE },
    { label: "Recorded trial status", value: counts.TRIALING },
    { label: "No subscription record", value: counts.NO_SUBSCRIPTION },
  ];

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-800 bg-slate-950 text-white">
        <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
          <p className="text-sm font-semibold text-teal-300">
            DentalFlow platform operations
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl">
            Platform overview
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-300">
            Verified operator · MFA required · Read-only access
          </p>
          <nav
            aria-label="Platform navigation"
            className="mt-5 flex flex-wrap gap-3"
          >
            <Link
              aria-current="page"
              className="inline-flex min-h-11 items-center rounded-lg bg-slate-800 px-4 text-sm font-medium"
              href="/platform-admin"
            >
              Overview
            </Link>
            {process.env.DENTALFLOW_PLATFORM_CLINIC_DIRECTORY_ENABLED ===
              "true" && (
              <Link
                className="inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium"
                href="/platform-admin/clinics"
              >
                Clinics
              </Link>
            )}
            {process.env.DENTALFLOW_PLATFORM_CAMPAIGNS_ENABLED === "true" && (
              <Link
                className="inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium"
                href="/platform-admin/campaigns"
              >
                Campaigns
              </Link>
            )}
            {process.env.DENTALFLOW_PLATFORM_RECEIPTS_ENABLED === "true" && (
              <Link
                className="inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium"
                href="/platform-admin/receipts"
              >
                Recorded payments
              </Link>
            )}
            {process.env.DENTALFLOW_PLATFORM_AUDIT_ENABLED === "true" && (
              <Link
                className="inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium"
                href="/platform-admin/audit"
              >
                Audit history
              </Link>
            )}
          </nav>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <section aria-label="Platform metrics">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {cards.map((card) => (
              <article
                className="rounded-2xl border border-slate-200 bg-white p-5"
                key={card.label}
              >
                <h2 className="text-sm font-medium text-slate-600">
                  {card.label}
                </h2>
                <p className="mt-3 text-3xl font-semibold tabular-nums">
                  {format.format(card.value)}
                </p>
              </article>
            ))}
          </div>
        </section>
        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
          <h2 className="text-xl font-semibold">
            Subscription status breakdown
          </h2>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Each existing clinic is counted once using its latest stored
            subscription record. Statuses are not verified live with the payment
            provider and do not establish paid access or revenue. Test or
            demonstration clinics may be included.
          </p>
          <dl className="mt-5 divide-y divide-slate-100">
            {Object.entries(counts).map(([status, count]) => (
              <div
                className="flex items-center justify-between gap-4 py-3 text-sm"
                key={status}
              >
                <dt className="break-words text-slate-700">
                  {status.replaceAll("_", " ").toLowerCase()}
                </dt>
                <dd className="font-semibold tabular-nums">
                  {format.format(count)}
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
          <h2 className="text-xl font-semibold">Billing webhook backlog</h2>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Stored unresolved events and processing leases at least five minutes
            old. This is not a live provider reconciliation or alert.
          </p>
          {overview.webhookBacklog ? (
            <dl className="mt-5 divide-y divide-slate-100">
              {Object.entries(overview.webhookBacklog).map(
                ([status, count]) => (
                  <div
                    className="flex items-center justify-between gap-4 py-3 text-sm"
                    key={status}
                  >
                    <dt className="break-words text-slate-700">
                      {status.replaceAll("_", " ").toLowerCase()}
                    </dt>
                    <dd className="font-semibold tabular-nums">
                      {format.format(count)}
                    </dd>
                  </div>
                ),
              )}
            </dl>
          ) : (
            <p role="alert" className="mt-4 text-sm text-amber-800">
              Webhook backlog unavailable. Do not assume there are no failures.
            </p>
          )}
        </section>
        <p className="mt-6 text-sm text-slate-600">
          Revenue reconciliation, account actions and clinical records are not
          available in this view.
        </p>
        <Link
          className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-teal-800 underline"
          href="/"
        >
          Return to workspace
        </Link>
      </div>
    </main>
  );
}
