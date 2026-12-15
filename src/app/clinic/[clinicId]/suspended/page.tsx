import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { signOut } from "@/features/auth/sign-out-action";
import { requireClinicMembership } from "@/features/auth/lib/server-auth";
import { isClinicSuspended } from "@/features/clinic-access/lib/access-state";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

export default async function ClinicSuspendedPage({
  params,
}: {
  params: Promise<{ clinicId: string }>;
}) {
  const parsed = z
    .string()
    .uuid()
    .safeParse((await params).clinicId);
  if (!parsed.success) notFound();

  const membership = await requireClinicMembership(parsed.data, {
    allowUnpaid: true,
    allowSuspended: true,
  });
  if (!(await isClinicSuspended(prisma, membership.clinicId))) {
    redirect(`/clinic/${membership.clinicId}`);
  }

  return (
    <main className="grid min-h-svh place-items-center bg-slate-50 px-4 py-10 text-slate-900">
      <section
        aria-labelledby="access-heading"
        className="w-full max-w-xl rounded-2xl border border-amber-200 bg-white p-6 shadow-sm sm:p-9"
      >
        <p className="text-sm font-semibold text-amber-800">
          DentalFlow · Workspace access
        </p>
        <h1
          className="mt-3 text-2xl font-semibold tracking-tight"
          id="access-heading"
        >
          This clinic workspace is temporarily unavailable
        </h1>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Clinic records and subscription details have been preserved. The owner
          can still review subscription billing and contact support.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            className="inline-flex min-h-11 items-center rounded-lg bg-teal-800 px-4 text-sm font-semibold text-white hover:bg-teal-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
            href={`/clinic/${membership.clinicId}/billing`}
          >
            View subscription billing
          </Link>
          <Link
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
            href={`/clinic/${membership.clinicId}/support`}
          >
            Contact support
          </Link>
          <form action={signOut}>
            <button
              className="min-h-11 rounded-lg px-4 text-sm font-semibold text-slate-700 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
              type="submit"
            >
              Sign out
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
