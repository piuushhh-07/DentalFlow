import type { Metadata } from "next";
import Link from "next/link";

import { requirePlatformAdmin } from "@/features/platform-admin/lib/server-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Platform operations",
  robots: { index: false, follow: false },
};

export default async function PlatformAdminPage() {
  await requirePlatformAdmin("VIEW_OVERVIEW");

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-5 py-14 sm:px-8">
      <p className="text-sm font-semibold text-teal-800">
        DentalFlow platform operations
      </p>
      <h1 className="mt-4 text-4xl font-semibold tracking-tight">
        Administrator workspace
      </h1>
      <section className="mt-8 rounded-2xl border border-slate-200 p-6">
        <h2 className="text-xl font-semibold">Restricted access</h2>
        <p className="mt-3 leading-7 text-slate-600">
          Your platform administrator identity and MFA assurance have been
          verified. Platform metrics and administrative operations are not
          enabled in this increment.
        </p>
      </section>
      <Link
        className="mt-6 inline-flex min-h-11 items-center text-sm font-medium text-teal-800"
        href="/"
      >
        Return to workspace
      </Link>
    </main>
  );
}
