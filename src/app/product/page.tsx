import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  ClipboardCheck,
  HeartHandshake,
  Receipt,
  Users,
} from "lucide-react";

import { registrationCallback } from "@/features/auth/lib/owner-registration";
import { DENTALFLOW_COMMERCIAL_PLANS } from "@/features/billing/lib/billing-commercial-plans";

import { marketingMetadata } from "@/features/marketing/lib/marketing-seo";

export const dynamic = "force-dynamic";

export function generateMetadata() {
  return marketingMetadata(
    "/product",
    "Dental clinic management software",
    "Manage appointments, patient records, treatment plans and follow-ups in one DentalFlow clinic workspace.",
    process.env,
  );
}

const features = [
  {
    icon: CalendarDays,
    title: "Organise every appointment",
    description: "Manage your calendar, dentists and treatment chairs.",
  },
  {
    icon: Users,
    title: "Keep patient records connected",
    description: "Bring patient information and treatment history together.",
  },
  {
    icon: ClipboardCheck,
    title: "Follow through on care",
    description: "Track treatment visits, preventive recalls and follow-ups.",
  },
  {
    icon: Receipt,
    title: "Understand treatment finances",
    description: "Record estimates, payments and outstanding balances.",
  },
];

const primaryLink =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2";

export default function ProductPage() {
  const registrationOpen = registrationCallback(process.env) !== null;
  const primaryHref = registrationOpen ? "/register" : "/login";
  const primaryLabel = registrationOpen ? "Create your account" : "Sign in";
  const monthlyPlans = DENTALFLOW_COMMERCIAL_PLANS.filter(
    (plan) => plan.interval === "MONTH",
  );
  const price = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  });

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
            className="flex flex-wrap items-center gap-4 text-sm font-medium"
          >
            <Link className="hover:text-teal-800" href="/product/features">
              Features
            </Link>
            <Link className="hover:text-teal-800" href="/product/pricing">
              Pricing
            </Link>
            <Link className="hover:text-teal-800" href="/product/demo">
              Demo
            </Link>
            <Link className="hover:text-teal-800" href="/product/faq">
              FAQ
            </Link>
            <Link className="hover:text-teal-800" href="/product/contact">
              Contact
            </Link>
            <Link className="hover:text-teal-800" href="/login">
              Sign in
            </Link>
          </nav>
        </div>
      </header>
      <main>
        <section className="bg-slate-950 text-white">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="text-sm font-semibold text-teal-300">
                Built for dental clinics in India
              </p>
              <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-6xl">
                A better flow for every clinic.
              </h1>
              <p className="mt-5 max-w-lg text-base leading-7 text-slate-300">
                Manage patient records, appointments, treatment plans and
                follow-ups from one connected clinic workspace.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link className={primaryLink} href={primaryHref}>
                  {primaryLabel}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
                <Link
                  className="inline-flex min-h-11 items-center rounded-xl border border-slate-600 px-5 text-sm font-semibold hover:bg-slate-800"
                  href="/product/demo"
                >
                  Explore demo
                </Link>
              </div>
              {!registrationOpen && (
                <p className="mt-4 text-sm text-slate-400">
                  New clinic registration is not open yet.
                </p>
              )}
            </div>
            <div className="rounded-2xl border border-slate-700 bg-slate-900 p-5 sm:p-7">
              <p className="text-xs font-medium uppercase tracking-widest text-teal-300">
                A typical clinic workflow
              </p>
              <ol className="mt-5 space-y-3">
                {[
                  "Register a patient",
                  "Schedule a visit",
                  "Record treatment and payments",
                  "Plan the next follow-up",
                ].map((step, index) => (
                  <li
                    className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-800 p-4 text-sm"
                    key={step}
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-teal-900 text-teal-200">
                      {index + 1}
                    </span>
                    {step}
                  </li>
                ))}
              </ol>
              <p className="mt-4 text-xs text-slate-400">
                Workflow illustration, not a live patient dashboard.
              </p>
            </div>
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8" id="features">
          <h2 className="text-3xl font-semibold tracking-tight">
            Less admin. More continuity of care.
          </h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map(({ icon: Icon, title, description }) => (
              <article
                className="rounded-2xl border border-slate-200 p-5"
                key={title}
              >
                <Icon aria-hidden="true" className="size-6 text-teal-700" />
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  {description}
                </p>
              </article>
            ))}
          </div>
        </section>
        <section className="bg-slate-50" id="pricing">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
            <h2 className="text-3xl font-semibold tracking-tight">
              A plan for your clinic
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Planned subscription prices. Availability and final recurring
              payment terms are confirmed in Billing.
            </p>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {monthlyPlans.map((plan) => (
                <article
                  className="rounded-2xl border border-slate-200 bg-white p-6"
                  key={plan.code}
                >
                  <h3 className="text-lg font-semibold">{plan.displayName}</h3>
                  <p className="mt-4 text-3xl font-semibold">
                    {price.format(plan.amountMinor / 100)}
                    <span className="text-sm font-normal text-slate-600">
                      {" "}
                      / month
                    </span>
                  </p>
                  <p className="mt-3 text-sm text-slate-600">
                    {plan.description}
                  </p>
                  <ul className="mt-5 space-y-2 text-sm text-slate-700">
                    <li>{plan.entitlements.maxDentists} dentists</li>
                    <li>{plan.entitlements.maxStaff} staff</li>
                    <li>
                      {plan.entitlements.maxPatients.toLocaleString("en-IN")}{" "}
                      patients
                    </li>
                  </ul>
                </article>
              ))}
            </div>
            <p className="mt-5 text-sm leading-6 text-slate-600">
              Features vary by plan. Trial availability is subject to
              eligibility and verified payment authorization. Review the charge
              date, recurring terms and cancellation conditions before
              authorizing.
            </p>
            <Link className={`${primaryLink} mt-6`} href="/product/pricing">
              Compare plans
            </Link>
          </div>
        </section>
      </main>
      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-slate-600 sm:px-8">
        <span>DentalFlow · Clinic management software</span>
        <Link className="font-medium text-teal-800" href="/portal">
          Patient portal
        </Link>
      </footer>
    </div>
  );
}
