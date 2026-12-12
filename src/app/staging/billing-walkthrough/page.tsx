import { unstable_cache } from "next/cache";
import { checkStagingCatalogue } from "@/features/billing/lib/staging-plan-evidence";
import { fetchRazorpayTestPlan } from "@/features/billing/lib/razorpay-client";
import { prisma } from "@/lib/db/prisma";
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

// Only a fixed set of commercial codes can trigger lookups. Keep the cache
// scoped to this deployment and independent of arbitrary request parameters.
const readCatalogue = unstable_cache(
  async () =>
    checkStagingCatalogue(
      process.env,
      () =>
        prisma.billingPlanVersion.findMany({
          where: {
            availableForSale: true,
            code: { in: DENTALFLOW_COMMERCIAL_PLANS.map((plan) => plan.code) },
          },
          orderBy: { version: "desc" },
          distinct: ["code"],
          select: {
            code: true,
            currency: true,
            amountMinor: true,
            interval: true,
            intervalCount: true,
            totalBillingCycles: true,
            trialDays: true,
            graceDays: true,
            entitlements: true,
            providerPlanId: true,
          },
        }),
      fetchRazorpayTestPlan,
    ),
  [
    "staging-catalogue",
    process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_URL ?? "local",
  ],
  { revalidate: 300 },
);

export default async function BillingWalkthroughPage({
  searchParams,
}: {
  searchParams: Promise<{ verify?: string | string[] }>;
}) {
  if (!isStagingBillingTarget(process.env)) notFound();
  const enabled = process.env.DENTALFLOW_AUTOPAY_TRIALS_ENABLED === "true";
  const requested = enabled && (await searchParams).verify === "plans";
  const report = requested ? await readCatalogue() : null;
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
        {enabled && (
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="text-lg font-semibold">Razorpay Test Mode plans</h2>
            <p className="text-sm text-slate-600">
              Compare the six clinic plans with Razorpay before reserving a
              trial. This read-only check creates no subscription or payment.
            </p>
            {!requested ? (
              <Link
                href="?verify=plans"
                prefetch={false}
                className="button-secondary"
              >
                Verify plan catalogue
              </Link>
            ) : !report ? (
              <p role="alert">
                The staging catalogue is unavailable. Pause checkout and check
                staging access.
              </p>
            ) : (
              <>
                <p role="status" className="font-semibold">
                  {report.verified} of {report.rows.length} plans verified
                </p>
                <ul className="divide-y divide-slate-100">
                  {report.rows.map((row) => (
                    <li
                      key={row.code}
                      className="flex flex-wrap justify-between gap-2 py-2 text-sm"
                    >
                      <span>
                        {row.label} ·{" "}
                        {row.interval === "MONTH" ? "Monthly" : "Yearly"} · ₹
                        {(row.amountMinor / 100).toLocaleString("en-IN")}
                      </span>
                      <span
                        className={
                          row.status === "Verified"
                            ? "font-medium text-teal-800"
                            : "font-medium text-amber-800"
                        }
                      >
                        {row.status}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-slate-600">
                  Checked{" "}
                  {new Date(report.checkedAt).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}{" "}
                  IST. Results may be reused for five minutes.
                </p>
                {report.verified !== report.rows.length && (
                  <p role="alert">
                    Resolve the unverified plans before starting checkout.
                  </p>
                )}
              </>
            )}
          </section>
        )}
        <Walkthrough plans={plans} />
        <section className="rounded-xl border bg-white p-6">
          <h2 className="text-lg font-semibold">Try the actual checkout</h2>
          <p className="my-3 text-sm text-slate-600">
            Sign in with a synthetic owner account. Use only a Razorpay
            subscription test card. Return to Billing and refresh authorization
            before the deadline. A trial authorization is separate from a paid
            subscription.
          </p>
          <Link className="button-secondary" href="/clinics">
            Open staging workspace
          </Link>
        </section>
      </div>
    </main>
  );
}
