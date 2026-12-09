"use client";

import Link from "next/link";
import { useState } from "react";

import { planComparisonValue } from "@/features/billing/lib/plan-selection";
import {
  pricingLimitRows,
  publicPricingPlans,
} from "@/features/marketing/lib/product-pricing";

import { commercialFeatureGroups } from "../lib/product-features";
import { registrationInterestHref } from "../lib/registration-interest";

const formatPrice = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function PublicPricing({
  registrationOpen,
}: Readonly<{ registrationOpen: boolean }>) {
  const [annual, setAnnual] = useState(false);
  const plans = publicPricingPlans();

  return (
    <>
      <div
        aria-label="Billing interval"
        className="mx-auto mt-8 flex w-fit gap-1 rounded-xl bg-slate-100 p-1"
        role="group"
      >
        {(["Monthly", "Yearly"] as const).map((label) => (
          <button
            aria-pressed={annual === (label === "Yearly")}
            className={
              annual === (label === "Yearly")
                ? "min-h-11 rounded-lg bg-white px-5 text-sm font-semibold text-teal-800 shadow-sm"
                : "min-h-11 rounded-lg px-5 text-sm font-medium text-slate-600"
            }
            key={label}
            onClick={() => setAnnual(label === "Yearly")}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
      <div aria-live="polite" className="mt-8 grid gap-5 lg:grid-cols-3">
        {plans.map((plan) => {
          const amount = annual ? plan.annualAmount : plan.monthlyAmount;
          const code = annual
            ? plan.code.replace(/_MONTHLY$/, "_ANNUAL")
            : plan.code;
          return (
            <article
              className={
                plan.name === "Professional"
                  ? "rounded-2xl border-2 border-teal-600 bg-white p-5 sm:p-6"
                  : "rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
              }
              key={plan.code}
            >
              <h2 className="text-xl font-semibold">{plan.name}</h2>
              <p className="mt-3 text-sm text-slate-600 lg:min-h-12">
                {plan.description}
              </p>
              <p className="mt-5 text-3xl font-semibold tracking-tight">
                {amount === null
                  ? "Unavailable"
                  : formatPrice.format(amount / 100)}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {annual ? "Billed yearly in full" : "Billed monthly"}
              </p>
              {annual && plan.annualSavings !== null && (
                <p className="mt-3 text-sm font-medium text-teal-800">
                  Save {formatPrice.format(plan.annualSavings / 100)} per year
                  compared with 12 monthly payments.
                </p>
              )}
              <ul className="mt-6 space-y-2 text-sm text-slate-700">
                {pricingLimitRows.map(({ key, label }) => (
                  <li key={key}>
                    {label}:{" "}
                    {planComparisonValue(plan.entitlements, key, "limit")}
                  </li>
                ))}
              </ul>
              <Link
                className="mt-6 flex min-h-11 items-center justify-center rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800"
                href={registrationInterestHref(code)}
              >
                {registrationOpen ? "Continue with" : "Explore"} {plan.name}
              </Link>
            </article>
          );
        })}
      </div>
      <section className="mt-14">
        <h2 className="text-2xl font-semibold">Compare plan capabilities</h2>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Based on planned commercial plan limits and feature entitlements.
          Clinic roles and configuration also affect access.
        </p>
        <div className="mt-6 space-y-3">
          {commercialFeatureGroups().map((feature) => (
            <article
              className="rounded-xl border border-slate-200 p-4"
              key={feature.key}
            >
              <h3 className="text-sm font-semibold">{feature.title}</h3>
              <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {plans.map((plan) => (
                  <div className="rounded-lg bg-slate-50 p-3" key={plan.code}>
                    <dt className="text-xs text-slate-600">{plan.name}</dt>
                    <dd className="mt-1 text-sm font-medium">
                      {planComparisonValue(
                        plan.entitlements,
                        feature.key,
                        "feature",
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
