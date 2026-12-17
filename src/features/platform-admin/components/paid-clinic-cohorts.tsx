import type { readPaidClinicCohorts } from "../lib/paid-clinic-cohorts";

type Report = Awaited<ReturnType<typeof readPaidClinicCohorts>>;

const format = new Intl.NumberFormat("en-IN");

export function PaidClinicCohorts({ report }: { report: Report | null }) {
  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
      <h2 className="text-xl font-semibold">Paying clinic activity</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        Distinct clinics with successful INR payment records in two adjacent
        30-day periods, excluding today in India time. Multiple payments from
        the same clinic count once per period.
      </p>
      {report ? (
        <>
          <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { label: "Prior period payers", value: report.prior },
              { label: "Recent period payers", value: report.current },
              { label: "Paid in both periods", value: report.returning },
              { label: "Prior period only", value: report.priorOnly },
              { label: "Recent period only", value: report.currentOnly },
            ].map(({ label, value }) => (
              <div key={label} className="rounded-xl bg-slate-50 p-4">
                <dt className="text-sm text-slate-600">{label}</dt>
                <dd className="mt-2 text-2xl font-semibold tabular-nums">
                  {format.format(value)}
                </dd>
              </div>
            ))}
            <div className="rounded-xl bg-slate-50 p-4">
              <dt className="text-sm text-slate-600">Repeat payment rate</dt>
              <dd className="mt-2 text-2xl font-semibold tabular-nums">
                {report.repeatRate === null
                  ? "Not available"
                  : report.repeatRate.toFixed(1) + "%"}
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-sm leading-6 text-slate-600">
            Repeat payment rate is the share of prior-period payers that paid
            again in the recent period. Annual subscribers may remain active
            without another payment; recent-period-only payers may be returning
            customers. This is not a churn or contractual retention measure.
            Test records may be included.
          </p>
        </>
      ) : (
        <p role="alert" className="mt-4 text-sm text-amber-800">
          Payment activity is unavailable. Do not interpret this as zero
          customers.
        </p>
      )}
    </section>
  );
}
