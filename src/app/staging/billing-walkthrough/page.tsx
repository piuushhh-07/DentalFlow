import { notFound } from "next/navigation";
import Link from "next/link";
import { DENTALFLOW_COMMERCIAL_PLANS } from "@/features/billing/lib/billing-commercial-plans";
import {
  isStagingBillingTarget,
  STAGING_BILLING_VERIFIED_MARKER,
} from "@/features/billing/lib/staging-webhook-target";
import { Walkthrough } from "./walkthrough";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Billing walkthrough | DentalFlow",
  robots: { index: false, follow: false },
};

export default function BillingWalkthroughPage() {
  if (!isStagingBillingTarget(process.env)) notFound();
  const plans = DENTALFLOW_COMMERCIAL_PLANS.map(
    ({ code, displayName, interval, amountMinor, entitlements }) => ({
      code,
      displayName,
      interval,
      amountMinor,
      patients: entitlements.maxPatients,
    }),
  );
  return (
    <main className="min-h-svh bg-slate-50 px-4 py-12 text-slate-900">
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="space-y-3">
          <p className="text-sm font-semibold text-teal-800">
            {STAGING_BILLING_VERIFIED_MARKER}
          </p>
          <h1 className="text-4xl font-semibold tracking-tight">
            Billing walkthrough
          </h1>
          <p className="max-w-2xl text-slate-600">
            Explore a clinic subscription with a sample patient and a simulated
            checkout. Refresh to start again.
          </p>
        </header>
        <Walkthrough plans={plans} />
        <section className="rounded-xl border bg-white p-6">
          <h2 className="text-lg font-semibold">Try the actual checkout</h2>
          <p className="my-3 text-sm text-slate-600">
            Open your synthetic owner workspace, choose Billing and complete
            Razorpay Test Mode checkout. Return to Billing to check activation
            and the payment record.
          </p>
          <Link className="button-secondary" href="/clinics">
            Open staging workspace
          </Link>
        </section>
      </div>
    </main>
  );
}
