import Link from "next/link";

import { SalesEnquiryForm } from "@/features/marketing/components/sales-enquiry-form";
import { salesEnquiryConfig } from "@/features/marketing/lib/sales-enquiry";

import { MarketingHeader } from "@/features/marketing/components/marketing-header";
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
    <div className="bg-slate-50 text-slate-900">
      <MarketingHeader currentPath="/product/contact" />
      <main
        className="mx-auto max-w-3xl px-5 py-14 sm:px-8"
        id="marketing-main"
        tabIndex={-1}
      >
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
