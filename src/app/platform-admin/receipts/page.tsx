import type { Metadata } from "next";
import Link from "next/link";

import { PaidClinicCohorts } from "@/features/platform-admin/components/paid-clinic-cohorts";
import { PaymentTrends } from "@/features/platform-admin/components/payment-trends";
import { formatRecordedRupees } from "@/features/platform-admin/lib/recorded-receipts";
import { loadRecordedReceipts } from "@/features/platform-admin/lib/recorded-receipts-loader";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Platform recorded subscription payments",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PlatformReceiptsPage() {
  const report = await loadRecordedReceipts();

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-slate-950 text-white">
        <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
          <Link className="inline-block py-3 underline" href="/platform-admin">
            Platform overview
          </Link>
          <h1 className="mt-3 text-3xl font-semibold">Recorded payments</h1>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <p className="text-sm leading-6 text-slate-600">
          Gross successful INR subscription payments recorded over the preceding
          30 days. Test or demonstration payments may be included.
        </p>
        <p className="mt-2 text-sm text-slate-600">
          As of {report.end.toISOString()} (exclusive).
        </p>
        <section className="mt-6 grid gap-4 sm:grid-cols-2">
          <article className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-medium">Recorded gross amount</h2>
            <p className="mt-3 break-words text-2xl font-semibold">
              {formatRecordedRupees(report.amountMinor)}
            </p>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-medium">Successful payment records</h2>
            <p className="mt-3 break-words text-2xl font-semibold">
              {new Intl.NumberFormat("en-IN").format(report.count)}
            </p>
          </article>
        </section>
        <PaymentTrends report={report.trends} />
        <PaidClinicCohorts report={report.cohorts} />
        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-xl font-semibold">
            Stored webhook and payment reconciliation
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Compares successful local payment rows with processed
            subscription-charge webhook records from{" "}
            {report.start.toISOString()} through {report.end.toISOString()}{" "}
            (exclusive). Matching counterparts may precede the reporting window.
            A match requires captured status, provider payment ID, amount,
            currency, subscription and invoice fields to agree. This checks only
            DentalFlow&apos;s stored records; it is not an independent Razorpay
            reconciliation.
          </p>
          {report.reconciliation ? (
            <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-sm text-slate-600">
                  Successful payment rows
                </dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {new Intl.NumberFormat("en-IN").format(
                    report.reconciliation.succeededPayments,
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-600">
                  Matched processed events
                </dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {new Intl.NumberFormat("en-IN").format(
                    report.reconciliation.matchedPayments,
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-600">
                  Payments without a matching event
                </dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {new Intl.NumberFormat("en-IN").format(
                    report.reconciliation.paymentsWithoutEvent,
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-600">
                  Payment field mismatches
                </dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {new Intl.NumberFormat("en-IN").format(
                    report.reconciliation.paymentMismatches,
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-600">
                  Processed charge events
                </dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {new Intl.NumberFormat("en-IN").format(
                    report.reconciliation.processedChargeEvents,
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-600">
                  Charge events without a matching payment
                </dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {new Intl.NumberFormat("en-IN").format(
                    report.reconciliation.chargeEventsWithoutPayment,
                  )}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-4 text-sm font-medium text-amber-800" role="alert">
              Reconciliation data is unavailable. Do not treat stored revenue as
              reconciled.
            </p>
          )}
          {report.failedPaymentRecovery ? (
            <dl className="mt-5 grid gap-4 sm:grid-cols-3">
              {[
                [
                  "Failed receipts",
                  report.failedPaymentRecovery.failedPayments,
                ],
                [
                  "Recovered by a later capture",
                  report.failedPaymentRecovery.recoveredPayments,
                ],
                [
                  "Unresolved failures",
                  report.failedPaymentRecovery.unresolvedFailures,
                ],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-slate-600">{label}</dt>
                  <dd className="mt-1 text-2xl font-semibold">
                    {new Intl.NumberFormat("en-IN").format(Number(value))}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-4 text-sm font-medium text-amber-800" role="alert">
              Failed-payment recovery reconciliation is unavailable.
            </p>
          )}
          <p className="mt-4 text-sm text-slate-600">
            Test or demonstration records may be included. Verify against the
            provider before recognizing revenue or resolving an operational
            discrepancy.
          </p>
        </section>
        {report.providerCheck && (
          <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-xl font-semibold">
              Razorpay Test Mode payment sample
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Read-only check of up to five recent stored payments against
              Razorpay. Matches capture status, amount, currency and invoice.
              Refunds are flagged as discrepancies. This is not a complete
              provider reconciliation or proof of settlement.
            </p>
            <dl className="mt-5 grid gap-4 sm:grid-cols-2">
              {[
                ["Sampled", report.providerCheck.sampled],
                ["Matched", report.providerCheck.matched],
                ["Discrepancies", report.providerCheck.discrepancies],
                ["Unavailable", report.providerCheck.unavailable],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-slate-600">{label}</dt>
                  <dd className="mt-1 text-2xl font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            {report.providerCheck.truncated && (
              <p className="mt-4 text-sm text-slate-600">
                Additional payments exist outside this sample.
              </p>
            )}
          </section>
        )}
        <p className="mt-6 text-sm leading-6 text-slate-600">
          Aggregate revenue is not verified against the payment provider. This
          is not settled or net revenue, MRR, ARR, profit, or a tax report.
          Refunds, fees, test-mode separation and provider reconciliation are
          not included.
        </p>
        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-xl font-semibold">
            Estimated recurring run rate
          </h2>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Includes active subscriptions with matching stored payment evidence.
            A first-period discount counts only when a redeemed one-cycle coupon
            snapshot matches the stored payment. Later periods require the
            contracted price. Excludes expired periods, scheduled cancellations
            and unpaid trials. These estimates use local records only and may
            include test data.
          </p>
          <dl className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-sm">Estimated MRR</dt>
              <dd className="break-words text-2xl font-semibold">
                {formatRecordedRupees(report.estimates.monthlyMinor)}
              </dd>
            </div>
            <div>
              <dt className="text-sm">Estimated ARR</dt>
              <dd className="break-words text-2xl font-semibold">
                {formatRecordedRupees(report.estimates.annualMinor)}
              </dd>
            </div>
          </dl>
          <h3 className="mt-5 font-semibold">
            Included clinics · {report.estimates.count.toString()}
          </h3>
          <ul className="mt-2 divide-y divide-slate-100">
            {report.estimates.plans.map((plan) => (
              <li
                className="flex flex-wrap justify-between gap-3 py-3"
                key={plan.code}
              >
                <span>
                  {plan.label} · {plan.interval.toLowerCase()}
                </span>
                <span>
                  Clinics · {plan.count.toString()} ·{" "}
                  {formatRecordedRupees(plan.annualMinor)} ARR
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-slate-600">
            ARR annualizes current contracted recurring prices, not temporarily
            discounted receipts. MRR divides the total by 12 and rounds once to
            the nearest paise.
          </p>
          <h3 className="mt-5 font-semibold">Scheduled cancellations</h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Paid clinics excluded from the estimates above ·{" "}
            {report.estimates.scheduledCount.toString()}. Their current plans
            represent{" "}
            {formatRecordedRupees(report.estimates.scheduledAnnualMinor)} in
            annualized value. These clinics still have time left in their paid
            period.
          </p>
        </section>
        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-xl font-semibold">Trial conversion</h2>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Trials ending 7 to 37 days ago with stored AutoPay consent. A
            conversion requires a matching successful payment within seven days
            after the trial ends. Only retained records are counted.
          </p>
          <dl className="mt-5 grid gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-sm">Matured trials</dt>
              <dd>{report.lifecycle.matured.toString()}</dd>
            </div>
            <div>
              <dt className="text-sm">Converted trials</dt>
              <dd>{report.lifecycle.converted.toString()}</dd>
            </div>
            <div>
              <dt className="text-sm">Recorded conversion rate</dt>
              <dd>
                {report.lifecycle.conversion === null
                  ? "Not available"
                  : report.lifecycle.conversion.toFixed(1) + "%"}
              </dd>
            </div>
          </dl>
          <h3 className="mt-6 font-semibold">Recorded paid cancellations</h3>
          <p className="mt-2">
            {report.lifecycle.paidCancelledClinics.toString()} clinics
          </p>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Distinct clinics with retained cancelled subscriptions and earlier
            successful INR payments in the last 30-day cancellation window. This
            is not customer churn. Test records may be included, and no provider
            reconciliation is performed.
          </p>
        </section>
      </div>
    </main>
  );
}
