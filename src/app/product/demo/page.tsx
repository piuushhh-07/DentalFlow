import Link from "next/link";

import { registrationCallback } from "@/features/auth/lib/owner-registration";
import { ProductDemo } from "@/features/marketing/components/product-demo";

import { MarketingHeader } from "@/features/marketing/components/marketing-header";
import { marketingMetadata } from "@/features/marketing/lib/marketing-seo";

export const dynamic = "force-dynamic";

export function generateMetadata() {
  return marketingMetadata(
    "/product/demo",
    "Interactive product tour",
    "Explore a fictional DentalFlow clinic workflow without creating an account.",
    process.env,
  );
}

export default function ProductDemoPage() {
  const registrationOpen = registrationCallback(process.env) !== null;

  return (
    <div className="bg-slate-50 text-slate-900">
      <MarketingHeader currentPath="/product/demo" />
      <main
        className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16"
        id="marketing-main"
        tabIndex={-1}
      >
        <p className="text-sm font-semibold text-teal-800">
          Interactive product tour
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">
          Explore a day at an example clinic
        </h1>
        <p className="mt-4 max-w-2xl leading-7 text-slate-600">
          Navigate five illustrated workflows using fictional data. This
          read-only tour is not the live clinic workspace and cannot create
          patient records, appointments or payments.
        </p>
        <ProductDemo />
        <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-xl font-semibold">Explore your options</h2>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              className="inline-flex min-h-11 items-center rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800"
              href="/product/pricing"
            >
              Compare plans
            </Link>
            <Link
              className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 px-5 text-sm font-medium"
              href={registrationOpen ? "/register" : "/login"}
            >
              {registrationOpen ? "Create your account" : "Sign in"}
            </Link>
          </div>
          {!registrationOpen && (
            <p className="mt-4 text-sm text-slate-600">
              New clinic registration is not open yet.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
