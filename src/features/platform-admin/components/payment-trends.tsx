import { formatRecordedRupees } from "../lib/recorded-receipts";
import type { readPaymentTrends } from "../lib/payment-trends";

type Report = Awaited<ReturnType<typeof readPaymentTrends>>;

export function PaymentTrends({ report }: { report: Report | null }) {
  const max =
    report?.daily.reduce(
      (highest, day) =>
        day.amountMinor > highest ? day.amountMinor : highest,
      BigInt(0),
    ) ?? BigInt(0);

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
      <h2 className="text-xl font-semibold">Recorded payment trends</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        Last 30 complete calendar days in India time, compared with the prior
        30 days. Gross successful INR payment records only; test records may
        be included. Not settled revenue or a provider-reconciled report.
      </p>
      {report ? (
        <>
          <dl className="mt-5 grid gap-4 sm:grid-cols-2">
            {[
              { label: "Recent 30 days", total: report.current },
              { label: "Prior 30 days", total: report.previous },
            ].map(({ label, total }) => (
              <div key={label} className="rounded-xl bg-slate-50 p-4">
                <dt className="text-sm text-slate-600">{label}</dt>
                <dd className="mt-2 break-words text-2xl font-semibold">
                  {formatRecordedRupees(total.amountMinor)}
                </dd>
                <dd className="mt-1 text-sm text-slate-600">
                  {total.count.toString()} successful payment records
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-72 text-left text-sm">
              <thead className="border-b text-slate-600">
                <tr>
                  <th scope="col" className="py-2 pr-3">
                    Date (IST)
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    Gross amount
                  </th>
                  <th scope="col" className="py-2 text-right">
                    Payments
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.daily.map((day) => (
                  <tr key={day.day}>
                    <th
                      scope="row"
                      className="whitespace-nowrap py-2 pr-3 font-normal"
                    >
                      {day.day}
                    </th>
                    <td className="min-w-32 py-2 pr-3">
                      <span>{formatRecordedRupees(day.amountMinor)}</span>
                      <div
                        aria-hidden="true"
                        className="mt-1 h-1.5 rounded bg-slate-100"
                      >
                        <div
                          className="h-full rounded bg-teal-700"
                          style={{
                            width:
                              max > BigInt(0)
                                ? Number(
                                    (day.amountMinor * BigInt(100)) / max,
                                  ) + "%"
                                : "0%",
                          }}
                        />
                      </div>
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {day.count.toString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p role="alert" className="mt-4 text-sm text-amber-800">
          Payment trends are unavailable. Missing data is not zero revenue.
        </p>
      )}
    </section>
  );
}
