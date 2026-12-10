import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { AppShell } from "@/components/layout/app-shell";
import { ClinicAccessDeniedError } from "@/features/auth/lib/authorization";
import { requireClinicMembership } from "@/features/auth/lib/server-auth";

export const dynamic = "force-dynamic";

const topics = [
  {
    title: "Signing in",
    detail:
      "Check that you are using your clinic account. Use password recovery if needed. Never share a password, sign-in link or verification code.",
  },
  {
    title: "Subscription and payments",
    detail:
      "Review your subscription status in Billing. If a payment appears pending, do not repeat the payment until its status has been checked.",
  },
  {
    title: "Clinic access",
    detail:
      "Ask your clinic owner to review your team membership and permissions. Do not use another team member's account.",
  },
  {
    title: "Reporting a technical issue",
    detail:
      "Record the date, time, feature affected and any displayed support reference. Remove patient information and credentials before sharing diagnostics.",
  },
];

export default async function ClinicSupportPage({
  params,
}: {
  params: Promise<{ clinicId: string }>;
}) {
  const parsed = z
    .string()
    .uuid()
    .safeParse((await params).clinicId);
  if (!parsed.success) notFound();

  let membership;
  try {
    membership = await requireClinicMembership(parsed.data, {
      allowUnpaid: true,
    });
  } catch (error) {
    if (error instanceof ClinicAccessDeniedError) notFound();
    throw error;
  }

  return (
    <AppShell
      clinicId={membership.clinicId}
      activeSection="support"
      allowUnpaid
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <header>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
            Help centre
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Find guidance for your DentalFlow workspace, account and billing.
          </p>
        </header>
        <section
          aria-label="Common questions"
          className="grid gap-4 sm:grid-cols-2"
        >
          {topics.map((topic) => (
            <article
              key={topic.title}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <h2 className="font-semibold text-slate-900">{topic.title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {topic.detail}
              </p>
            </article>
          ))}
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Useful links</h2>
          <div className="mt-3 flex flex-wrap gap-4 text-sm font-medium text-teal-800">
            <Link
              className="underline"
              href={`/clinic/${membership.clinicId}/billing`}
            >
              Subscription and billing
            </Link>
            <Link className="underline" href="/product/faq">
              Product FAQ
            </Link>
          </div>
        </section>
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="font-semibold text-slate-900">Need more help?</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            In-app ticket submission is not available yet. Use your existing
            approved support channel, if one has been provided. Do not send
            patient records, clinical details, payment credentials or passwords.
          </p>
        </section>
      </div>
    </AppShell>
  );
}
