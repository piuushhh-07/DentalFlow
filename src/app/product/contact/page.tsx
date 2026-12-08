import Link from "next/link";

import { SalesEnquiryForm } from "@/features/marketing/components/sales-enquiry-form";
import { salesEnquiryConfig } from "@/features/marketing/lib/sales-enquiry";

import { marketingMetadata } from "@/features/marketing/lib/marketing-seo";

export const dynamic = "force-dynamic";

export function generateMetadata() {
  return marketingMetadata(
    "/product/contact",
    "Contact sales",
    "Contact DentalFlow about clinic subscriptions and product demos.",
    process.env,
  );
}

export default function ProductContactPage() {
  const enabled = salesEnquiryConfig(process.env) !== null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8">
          <Link className="text-lg font-semibold" href="/product">
            DentalFlow
          </Link>
          <nav
            aria-label="Product navigation"
            className="flex flex-wrap gap-4 text-sm font-medium"
          >
            <Link href="/product/pricing">Pricing</Link>
            <Link href="/product/demo">Demo</Link>
            <Link href="/product/faq">FAQ</Link>
            <Link href="/login">Sign in</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-14 sm:px-8">
        <h1 className="text-4xl font-semibold tracking-tight">Contact sales</h1>
        <p className="mt-4 leading-7 text-slate-600">
          Ask about clinic plans, product demos or business enquiries.
        </p>
        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h2 className="text-xl font-semibold">Business enquiries</h2>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Use business contact details only. Do not include patient records,
            health information or payment details. If enabled, the form sends
            your details to our designated sales inbox for follow-up.
          </p>
          {enabled ? (
            <SalesEnquiryForm />
          ) : (
            <p className="mt-5 text-sm font-medium text-slate-700">
              Online enquiries are not available yet.
            </p>
          )}
          <Link
            className="mt-5 inline-block text-sm font-medium text-teal-800"
            href="/product/demo"
          >
            Explore the interactive product tour
          </Link>
        </section>
      </main>
    </div>
  );
}
