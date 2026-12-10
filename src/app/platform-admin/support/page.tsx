import type { Metadata } from "next";

import { loadSupportQueue } from "@/features/platform-admin/lib/support-queue-loader";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Platform support queue",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export default async function SupportQueuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { filters, rows } = await loadSupportQueue(await searchParams);
  return (
    <main className="min-h-screen bg-slate-50 p-5 text-slate-900 sm:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header>
          <p className="text-sm font-semibold text-teal-800">
            DentalFlow platform operations
          </p>
          <h1 className="mt-2 text-3xl font-semibold">Support queue</h1>
          <p className="mt-2 text-sm text-slate-600">
            Read-only triage. Verified support agent and MFA required.
            No clinical records or requester contact details are shown.
          </p>
        </header>
        <form
          action="/platform-admin/support"
          method="get"
          className="grid gap-4 rounded-xl border bg-white p-5 sm:grid-cols-3"
        >
          <label className="grid gap-2 text-sm">
            Status
            <select
              name="status"
              defaultValue={filters.status}
              className="min-h-11 rounded-md border px-3"
            >
              {["ALL", "OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].map(
                (status) => (
                  <option key={status} value={status}>
                    {status.replaceAll("_", " ")}
                  </option>
                ),
              )}
            </select>
          </label>
          <label className="grid gap-2 text-sm">
            Priority
            <select
              name="priority"
              defaultValue={filters.priority}
              className="min-h-11 rounded-md border px-3"
            >
              <option value="ALL">All priorities</option>
              <option value="NORMAL">Normal</option>
              <option value="HIGH">High</option>
            </select>
          </label>
          <label className="grid gap-2 text-sm">
            Clinic reference (optional)
            <input
              name="clinicId"
              defaultValue={filters.clinicId}
              maxLength={36}
              className="min-h-11 rounded-md border px-3"
            />
          </label>
          <button
            type="submit"
            className="min-h-11 rounded-md bg-teal-800 px-4 text-white"
          >
            Apply filters
          </button>
        </form>
        <section className="rounded-xl border bg-white p-5">
          <h2 className="font-semibold">Oldest 50 matching tickets</h2>
          {rows.length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">No matching tickets.</p>
          ) : (
            <ul className="mt-3 divide-y">
              {rows.map((row) => (
                <li key={row.id} className="space-y-2 py-4 text-sm">
                  <p className="font-medium">
                    {row.category} · {row.priority} ·{" "}
                    {row.status.replaceAll("_", " ")}
                  </p>
                  <p className="break-all">Ticket: {row.id}</p>
                  <p className="break-all">Clinic: {row.clinicId}</p>
                  <p className="text-slate-600">
                    {dateFormat.format(row.createdAt)} IST
                  </p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-sm text-slate-600">
            Status changes and customer replies are not available in this view.
          </p>
        </section>
      </div>
    </main>
  );
}
