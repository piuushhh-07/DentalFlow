import type { Metadata } from "next";
import Link from "next/link";

import {
  clinicDirectoryExportHref,
  clinicDirectoryFilters,
  clinicDirectoryHref,
} from "@/features/platform-admin/lib/clinic-directory";
import { ClinicAccessControl } from "@/features/platform-admin/components/clinic-access-control";
import { ClinicFeatureFlagControl } from "@/features/platform-admin/components/clinic-feature-flag-control";
import { loadClinicDirectory } from "@/features/platform-admin/lib/clinic-directory-loader";
import { platformSubscriptionStates } from "@/features/platform-admin/lib/overview-repository";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Platform clinic directory",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});

export default async function ClinicDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = clinicDirectoryFilters(await searchParams);
  const directory = await loadClinicDirectory(filters);

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-slate-950 text-white">
        <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
          <p className="text-sm font-semibold text-teal-300">
            DentalFlow platform operations
          </p>
          <h1 className="mt-3 text-3xl font-semibold">Clinic directory</h1>
          <nav aria-label="Platform navigation" className="mt-5 flex gap-4">
            <Link className="py-3 underline" href="/platform-admin">
              Overview
            </Link>
            <Link
              aria-current="page"
              className="py-3 font-semibold"
              href="/platform-admin/clinics"
            >
              Clinics
            </Link>
            {process.env.DENTALFLOW_PLATFORM_CAMPAIGNS_ENABLED === "true" && (
              <Link className="py-3 underline" href="/platform-admin/campaigns">
                Campaigns
              </Link>
            )}
          </nav>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <p className="text-sm leading-6 text-slate-600">
          Read-only clinic registration details and latest stored subscription
          status. This view does not verify paid access or expose patient
          records.
        </p>
        <form
          action="/platform-admin/clinics"
          method="get"
          className="mt-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4"
        >
          <label className="grid gap-2 text-sm font-medium">
            Clinic name
            <input
              className="min-h-11 rounded-lg border border-slate-300 px-3 text-base"
              name="q"
              defaultValue={filters.q}
              maxLength={80}
              placeholder="Search clinic name"
            />
          </label>
          <label className="grid gap-2 text-sm font-medium">
            Stored subscription status
            <select
              className="min-h-11 rounded-lg border border-slate-300 px-3 text-base"
              name="status"
              defaultValue={filters.status}
            >
              <option value="">All statuses</option>
              {platformSubscriptionStates.map((status) => (
                <option key={status} value={status}>
                  {status.replaceAll("_", " ").toLowerCase()}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-2 text-sm font-medium">
            Registered within
            <select
              className="min-h-11 rounded-lg border border-slate-300 px-3 text-base"
              name="registered"
              defaultValue={filters.registered}
            >
              <option value="">Any time</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </select>
          </label>
          <button
            className="min-h-11 self-end rounded-lg bg-teal-800 px-4 font-medium text-white"
            type="submit"
          >
            Apply filters
          </button>
        </form>
        <a
          href={clinicDirectoryExportHref(filters)}
          className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-800"
          rel="nofollow"
        >
          Export matching clinics (audited, no clinical fields)
        </a>
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold">Registered clinics</h2>
          <p className="mt-1 text-sm text-slate-600">
            Access restrictions do not cancel subscriptions or delete clinic
            records. Billing and support remain available while suspended.
          </p>
          {directory.rows.length === 0 ? (
            <p className="mt-5 text-sm text-slate-600">
              No clinics match these filters.
            </p>
          ) : (
            <div
              aria-label="Clinic directory results"
              className="mt-4 overflow-x-auto"
              role="region"
              tabIndex={0}
            >
              <table className="w-full min-w-[1200px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600">
                    <th className="px-3 py-3">Clinic</th>
                    <th className="px-3 py-3">Registered</th>
                    <th className="px-3 py-3">Stored status</th>
                    <th className="px-3 py-3">Workspace access</th>
                    {directory.canManageAccess && (
                      <th className="px-3 py-3">Admin action</th>
                    )}
                    {directory.canManageFeatureFlags && (
                      <th className="px-3 py-3">Optional feature rollout</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {directory.rows.map((clinic) => (
                    <tr className="border-b border-slate-100" key={clinic.id}>
                      <td className="max-w-xs break-words px-3 py-3 font-medium">
                        {clinic.name}
                      </td>
                      <td className="px-3 py-3">
                        {dateFormat.format(clinic.createdAt)}
                      </td>
                      <td className="px-3 py-3">
                        {clinic.status.replaceAll("_", " ").toLowerCase()}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={
                            clinic.suspended
                              ? "rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-800"
                              : "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800"
                          }
                        >
                          {clinic.suspended ? "Suspended" : "Active"}
                        </span>
                      </td>
                      {directory.canManageAccess && (
                        <td className="min-w-64 px-3 py-3">
                          <ClinicAccessControl
                            clinicId={clinic.id}
                            suspended={clinic.suspended}
                            version={clinic.accessVersion}
                          />
                        </td>
                      )}
                      {directory.canManageFeatureFlags && (
                        <td className="min-w-72 px-3 py-3">
                          <ClinicFeatureFlagControl
                            clinicId={clinic.id}
                            featureFlags={clinic.featureFlags}
                          />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <nav
            aria-label="Directory pages"
            className="mt-5 flex flex-wrap items-center gap-4 text-sm"
          >
            {directory.page > 1 && (
              <Link
                className="inline-flex min-h-11 items-center underline"
                href={clinicDirectoryHref(filters, directory.page - 1)}
              >
                Previous
              </Link>
            )}
            <span>Page {directory.page}</span>
            {directory.hasNext && (
              <Link
                className="inline-flex min-h-11 items-center underline"
                href={clinicDirectoryHref(filters, directory.page + 1)}
              >
                Next
              </Link>
            )}
          </nav>
        </section>
      </div>
    </main>
  );
}
