import type { Metadata } from "next";
import Link from "next/link";

import { formatRecordedRupees } from "@/features/platform-admin/lib/recorded-receipts";
import { loadRecordedReceipts } from "@/features/platform-admin/lib/recorded-receipts-loader";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Platform recorded subscription payments",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PlatformReceiptsPage() {
  const report = await loadRecordedReceipts();

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-slate-950 text-white">
        <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
          <Link className="inline-block py-3 underline" href="/platform-admin">
            Platform overview
          </Link>
          <h1 className="mt-3 text-3xl font-semibold">Recorded payments</h1>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <p className="text-sm leading-6 text-slate-600">
          Gross successful INR subscription payments recorded over the preceding
          30 days. Test or demonstration payments may be included.
        </p>
        <p className="mt-2 text-sm text-slate-600">
          As of {report.end.toISOString()} (exclusive).
        </p>
        <section className="mt-6 grid gap-4 sm:grid-cols-2">
          <article className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-medium">Recorded gross amount</h2>
            <p className="mt-3 break-words text-2xl font-semibold">
              {formatRecordedRupees(report.amountMinor)}
            </p>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-medium">Successful payment records</h2>
            <p className="mt-3 break-words text-2xl font-semibold">
              {new Intl.NumberFormat("en-IN").format(report.count)}
            </p>
          </article>
        </section>
        <p className="mt-6 text-sm leading-6 text-slate-600">
          Not verified against the payment provider. This is not settled or net
          revenue, MRR, ARR, profit, or a tax report. Refunds, fees, test-mode
          separation and provider reconciliation are not included.
        </p>
      </div>
    </main>
  );
}
