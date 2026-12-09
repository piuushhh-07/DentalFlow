import Link from "next/link";

import { registrationCallback } from "@/features/auth/lib/owner-registration";
import { PublicPricing } from "@/features/marketing/components/public-pricing";

import { marketingMetadata } from "@/features/marketing/lib/marketing-seo";

export const dynamic = "force-dynamic";

export function generateMetadata() {
  return marketingMetadata(
    "/product/pricing",
    "Plans and pricing",
    "Compare DentalFlow monthly and yearly subscription prices, clinic limits and plan-specific capabilities.",
    process.env,
  );
}

export default function ProductPricingPage() {
  const registrationOpen = registrationCallback(process.env) !== null;

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="border-b border-slate-100">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8">
          <Link className="text-lg font-semibold" href="/product">
            DentalFlow
          </Link>
          <nav
            aria-label="Product navigation"
            className="flex flex-wrap gap-4 text-sm font-medium"
          >
            <Link href="/product">Overview</Link>
            <Link href="/product/features">Features</Link>
            <Link href="/product/demo">Demo</Link>
            <Link href="/product/faq">FAQ</Link>
            <Link href="/product/contact">Contact</Link>
            <Link href="/login">Sign in</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="text-center">
          <p className="text-sm font-semibold text-teal-800">
            Plans and pricing
          </p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">
            Choose the right plan for your clinic
          </h1>
          <p className="mx-auto mt-4 max-w-xl leading-7 text-slate-600">
            Compare planned subscription prices in Indian rupees. The available
            price and payment terms are confirmed in Billing.
          </p>
          {!registrationOpen && (
            <p className="mt-4 text-sm font-medium text-slate-600">
              New clinic registration is not open yet.
            </p>
          )}
        </div>
        <PublicPricing registrationOpen={registrationOpen} />
        <section className="mt-12 rounded-2xl bg-slate-950 p-6 text-white sm:p-8">
          <h2 className="text-2xl font-semibold">
            Seven-day trial and billing
          </h2>
          <p className="mt-4 max-w-3xl text-sm leading-7 text-slate-300">
            When offered to eligible new clinics, the seven-day trial requires
            verified recurring payment authorization. The first subscription
            charge is scheduled after the trial. Review the exact amount,
            scheduled charge date and recurring interval in Billing before
            authorizing. The payment provider may require a verification payment
            for authorization.
          </p>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-300">
            Request cancellation before the first scheduled charge and confirm
            the cancellation status. Trial and paid checkout availability depend
            on eligibility and payment provider configuration.
          </p>
        </section>
      </main>
    </div>
  );
}
