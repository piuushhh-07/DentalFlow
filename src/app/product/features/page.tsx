import Link from "next/link";
import { ArrowRight, CheckCircle2, HeartHandshake } from "lucide-react";

import { registrationCallback } from "@/features/auth/lib/owner-registration";
import {
  commercialFeatureGroups,
  coreWorkflows,
} from "@/features/marketing/lib/product-features";

import { marketingMetadata } from "@/features/marketing/lib/marketing-seo";

export const dynamic = "force-dynamic";

export function generateMetadata() {
  return marketingMetadata(
    "/product/features",
    "Clinic management features",
    "Explore DentalFlow patient, clinical, scheduling and clinic management workflows, including plan-specific features.",
    process.env,
  );
}

export default function ProductFeaturesPage() {
  const registrationOpen = registrationCallback(process.env) !== null;

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="border-b border-slate-100">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8">
          <Link
            className="flex items-center gap-2 text-lg font-semibold"
            href="/product"
          >
            <HeartHandshake
              aria-hidden="true"
              className="size-8 rounded-lg bg-teal-700 p-1.5 text-white"
            />
            DentalFlow
          </Link>
          <nav
            aria-label="Product navigation"
            className="flex flex-wrap gap-4 text-sm font-medium"
          >
            <Link href="/product">Overview</Link>
            <Link href="/product/pricing">Pricing</Link>
            <Link href="/product/demo">Demo</Link>
            <Link href="/product/faq">FAQ</Link>
            <Link href="/product/contact">Contact</Link>
            <Link href="/login">Sign in</Link>
          </nav>
        </div>
      </header>
      <main>
        <section className="bg-slate-950 text-white">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
            <p className="text-sm font-semibold text-teal-300">
              Explore DentalFlow
            </p>
            <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">
              Connected clinic workflows
            </h1>
            <p className="mt-5 max-w-xl leading-7 text-slate-300">
              Explore tools for everyday patient care and clinic operations.
              Access depends on your plan, role and clinic configuration.
            </p>
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
          <h2 className="text-3xl font-semibold">Everyday clinic workflows</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {coreWorkflows.map((feature) => (
              <article
                className="rounded-2xl border border-slate-200 p-6"
                key={feature.title}
              >
                <CheckCircle2
                  aria-hidden="true"
                  className="size-6 text-teal-700"
                />
                <h3 className="mt-4 font-semibold">{feature.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  {feature.description}
                </p>
              </article>
            ))}
          </div>
        </section>
        <section className="bg-slate-50">
          <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
            <h2 className="text-3xl font-semibold">Plan-specific features</h2>
            <p className="mt-3 text-sm text-slate-600">
              Included in the planned commercial subscription catalogue.
            </p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {commercialFeatureGroups().map((feature) => (
                <article
                  className="rounded-2xl border border-slate-200 bg-white p-6"
                  key={feature.key}
                >
                  <p className="text-xs font-semibold text-teal-800">
                    {feature.plans.join(" · ")}
                  </p>
                  <h3 className="mt-3 font-semibold">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {feature.description}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
          <h2 className="text-3xl font-semibold">Find your clinic plan</h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-600">
            Review capacity limits and subscription terms before subscribing.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800"
              href="/product/pricing"
            >
              Explore pricing
              <ArrowRight aria-hidden="true" className="size-4" />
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
