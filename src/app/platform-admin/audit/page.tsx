import type { Metadata } from "next";
import Link from "next/link";

import { loadAuditHistory } from "@/features/platform-admin/lib/audit-history-loader";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Platform audit history",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Props = {
  searchParams: Promise<{ outcome?: string | string[] }>;
};

export default async function PlatformAuditPage({ searchParams }: Props) {
  const { outcome } = await searchParams;
  const rows = await loadAuditHistory(outcome);

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <Link className="inline-block py-3 underline" href="/platform-admin">
          Platform overview
        </Link>
        <h1 className="mt-3 text-3xl font-semibold">Operator audit history</h1>
        <p className="mt-3 text-sm text-slate-600">
          Latest 50 recorded decisions in the past 30 days. Authorization
          records reflect access decisions, not confirmed report delivery.
        </p>
        <nav className="mt-5 flex flex-wrap gap-4" aria-label="Audit filters">
          <Link href="/platform-admin/audit">All</Link>
          <Link href="/platform-admin/audit?outcome=AUTHORIZED">
            Authorized
          </Link>
          <Link href="/platform-admin/audit?outcome=DENIED">Denied</Link>
        </nav>
        {rows.length === 0 && (
          <p className="mt-6 text-sm">No matching audit records.</p>
        )}
        <ul className="mt-6 divide-y divide-slate-200">
          {rows.map((row) => (
            <li className="py-4" key={row.id}>
              <p className="font-medium">{row.outcome}</p>
              <p className="text-sm">{row.permission}</p>
              <p className="break-all text-sm">{row.actorUserId}</p>
              <p className="text-sm">{row.createdAt.toISOString()}</p>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-sm text-slate-600">
          No anonymous or non-allowlisted requests are recorded here.
        </p>
      </div>
    </main>
  );
}
