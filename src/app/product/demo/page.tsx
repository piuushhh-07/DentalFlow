import Link from "next/link";

import { registrationCallback } from "@/features/auth/lib/owner-registration";
import { ProductDemo } from "@/features/marketing/components/product-demo";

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
            <Link href="/product/features">Features</Link>
            <Link href="/product/pricing">Pricing</Link>
            <Link href="/product/faq">FAQ</Link>
            <Link href="/product/contact">Contact</Link>
            <Link href="/login">Sign in</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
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
