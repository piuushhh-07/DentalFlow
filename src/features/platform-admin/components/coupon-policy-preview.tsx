"use client";

import { useState } from "react";

import { DENTALFLOW_COMMERCIAL_PLANS } from "@/features/billing/lib/billing-commercial-plans";
import { previewCoupon } from "@/features/billing/lib/coupon-policy";

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});

const fieldClass = "min-h-11 rounded-lg border border-slate-300 bg-white px-3";

export function CouponPolicyPreview({ today }: Readonly<{ today: string }>) {
  const [code, setCode] = useState("LAUNCH-10");
  const [plan, setPlan] = useState("STARTER_MONTHLY");
  const [percent, setPercent] = useState("10");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [cap, setCap] = useState("100");
  const [firstOnly, setFirstOnly] = useState(true);
  const [history, setHistory] = useState(false);
  const [used, setUsed] = useState("0");
  const [clinicUsed, setClinicUsed] = useState(false);
  const startsAt = Date.parse(start + "T00:00:00+05:30");
  const endsAt = Date.parse(end + "T00:00:00+05:30") + 86400000;
  const result = previewCoupon(
    {
      code,
      planCodes: [plan],
      percent: Number(percent),
      startsAt,
      endsAt,
      maxRedemptions: Number(cap),
      firstSubscriptionOnly: firstOnly,
    },
    {
      planCode: plan,
      now: Date.parse(today + "T12:00:00+05:30"),
      totalRedemptions: used === "" ? NaN : Number(used),
      clinicRedemptions: clinicUsed ? 1 : 0,
      hasSubscriptionHistory: history,
    },
  );

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">Coupon policy preview</h2>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        Model an illustrative single-charge discount and eligibility rules.
        Nothing is saved, published, redeemed or sent to Razorpay. Existing
        prices and payment mandates remain unchanged.
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="grid gap-2 text-sm font-medium">
          Draft code
          <input
            className={fieldClass}
            maxLength={32}
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Eligible plan
          <select
            className={fieldClass}
            value={plan}
            onChange={(event) => setPlan(event.target.value)}
          >
            {DENTALFLOW_COMMERCIAL_PLANS.map((entry) => (
              <option key={entry.code} value={entry.code}>
                {entry.displayName} · {entry.interval.toLowerCase()}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Discount (%)
          <input
            className={fieldClass}
            type="number"
            min={1}
            max={50}
            value={percent}
            onChange={(event) => setPercent(event.target.value)}
          />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Starts on (IST)
          <input
            className={fieldClass}
            type="date"
            value={start}
            onChange={(event) => setStart(event.target.value)}
          />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Ends on (IST, inclusive)
          <input
            className={fieldClass}
            type="date"
            value={end}
            onChange={(event) => setEnd(event.target.value)}
          />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Total redemption limit
          <input
            className={fieldClass}
            type="number"
            min={1}
            max={10000}
            value={cap}
            onChange={(event) => setCap(event.target.value)}
          />
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Simulated prior redemptions
          <input
            className={fieldClass}
            type="number"
            min={0}
            value={used}
            onChange={(event) => setUsed(event.target.value)}
          />
        </label>
      </div>
      <div className="mt-5 grid gap-3 text-sm sm:grid-cols-3">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={firstOnly}
            onChange={(event) => setFirstOnly(event.target.checked)}
          />
          First subscription only
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={history}
            onChange={(event) => setHistory(event.target.checked)}
          />
          Simulated existing subscription
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={clinicUsed}
            onChange={(event) => setClinicUsed(event.target.checked)}
          />
          Simulated clinic already used code
        </label>
      </div>
      <div
        className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4"
        aria-live="polite"
      >
        <p className="text-sm font-semibold">
          Preview for {today}: {result.status.replaceAll("-", " ")}
        </p>
        {result.status === "eligible" && (
          <dl className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <dt className="text-sm">Standard price</dt>
              <dd>{money.format(result.originalMinor / 100)}</dd>
            </div>
            <div>
              <dt className="text-sm">Example discount</dt>
              <dd>{money.format(result.discountMinor / 100)}</dd>
            </div>
            <div>
              <dt className="text-sm">Illustrative charge</dt>
              <dd className="text-xl font-semibold">
                {money.format(result.exampleMinor / 100)}
              </dd>
            </div>
          </dl>
        )}
      </div>
    </section>
  );
}
