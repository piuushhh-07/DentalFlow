import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  findLegalPolicy,
  legalPolicies,
} from "@/features/marketing/lib/legal-policies";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Policy publication status",
  robots: { index: false, follow: false },
};

export default async function LegalPolicyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const policy = findLegalPolicy(slug);
  if (!policy) notFound();

  // Draft policy text is intentionally not rendered. Publication requires
  // a reviewed policy revision, not an environment flag alone.
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-5 py-14 sm:px-8">
      <Link className="text-sm font-medium text-teal-800" href="/product">
        DentalFlow
      </Link>
      <h1 className="mt-6 text-4xl font-semibold tracking-tight">
        {policy.title}
      </h1>
      <section className="mt-8 rounded-2xl border border-slate-200 p-6">
        <h2 className="text-xl font-semibold">Publication pending</h2>
        <p className="mt-3 leading-7 text-slate-600">
          This policy is under review and has not been published. This page
          does not establish contractual terms or provide a final privacy
          notice.
        </p>
      </section>
      <nav aria-label="Policy navigation" className="mt-8 flex flex-wrap gap-4">
        {legalPolicies.map((item) => (
          <Link
            aria-current={item.slug === slug ? "page" : undefined}
            className="text-sm font-medium text-teal-800 underline"
            href={"/product/legal/" + item.slug}
            key={item.slug}
          >
            {item.title}
          </Link>
        ))}
      </nav>
      <Link
        className="mt-8 inline-block text-sm font-medium text-teal-800"
        href="/product/faq"
      >
        Explore product questions
      </Link>
    </main>
  );
}
