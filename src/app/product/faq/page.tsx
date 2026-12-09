import Link from "next/link";

import { registrationCallback } from "@/features/auth/lib/owner-registration";

import { marketingMetadata } from "@/features/marketing/lib/marketing-seo";

export const dynamic = "force-dynamic";

export function generateMetadata() {
  return marketingMetadata(
    "/product/faq",
    "Frequently asked questions",
    "Find answers about DentalFlow clinic setup, plans, trials and data access.",
    process.env,
  );
}

const groups = [
  {
    title: "Getting started",
    items: [
      {
        question: "What is DentalFlow?",
        answer:
          "DentalFlow is a clinic workspace for managing patient records, appointments, treatment plans, recorded payments and follow-ups. Available tools depend on your subscription and clinic role.",
      },
      {
        question: "Can I explore DentalFlow before registering?",
        answer:
          "Yes. The public product tour uses fictional data and requires no account. It illustrates workflows without accessing live clinical records or processing payments.",
      },
      {
        question: "How do I set up my clinic?",
        answer:
          "When registration is open, create an account, verify your email, register your clinic and choose an available subscription. The setup guide helps you configure clinic resources and add your first patient and appointment.",
      },
    ],
  },
  {
    title: "Subscriptions and billing",
    items: [
      {
        question: "Which subscription plans are available?",
        answer:
          "The planned catalogue contains Starter, Professional and Clinic Plus, each with monthly and annual billing options. Compare the published limits and features on the pricing page. Billing confirms actual availability and payment terms.",
      },
      {
        question: "How does the seven-day trial work?",
        answer:
          "When offered to an eligible new clinic, the trial requires verified recurring payment authorization. Review the exact charge date, amount and billing interval before authorizing. The provider may require a verification payment. A trial does not start merely by viewing pricing.",
      },
      {
        question: "Will I be charged automatically?",
        answer:
          "An authorized recurring subscription schedules its first subscription charge after the trial and subsequent charges at the agreed interval. The exact terms appear during authorization. Availability depends on provider configuration.",
      },
      {
        question: "How can I cancel before the first charge?",
        answer:
          "Use the clinic Billing page to request cancellation before the scheduled charge and check that cancellation is confirmed. A submitted request is not necessarily a completed cancellation.",
      },
      {
        question: "Can I change my subscription?",
        answer:
          "Eligible active subscriptions can request a plan change through Billing. Review the effective date, recurring amount and capacity implications before confirming. Changes depend on subscription status and provider confirmation.",
      },
    ],
  },
  {
    title: "Clinic records and access",
    items: [
      {
        question: "Who can access my clinic records?",
        answer:
          "Protected clinic workflows check authenticated clinic membership and applicable permissions. Owners and staff have different access. Keep individual credentials private and revoke access when team members leave.",
      },
      {
        question: "What happens if my subscription expires?",
        answer:
          "Paid workspace access is restricted when subscription eligibility ends. Expiry does not itself delete the clinic records. Retention and deletion obligations must be addressed separately under applicable policies.",
      },
      {
        question: "Does the public demo contain real patient information?",
        answer:
          "No. The public tour contains fictional examples only. Do not enter or share patient information in public marketing or sales communications.",
      },
    ],
  },
] as const;

export default function ProductFaqPage() {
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
            <Link href="/product/features">Features</Link>
            <Link href="/product/pricing">Pricing</Link>
            <Link href="/product/demo">Demo</Link>
            <Link href="/product/contact">Contact</Link>
            <Link href="/login">Sign in</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-5 py-14 sm:px-8 sm:py-20">
        <p className="text-sm font-semibold text-teal-800">DentalFlow FAQ</p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">
          Frequently asked questions
        </h1>
        <p className="mt-4 max-w-2xl leading-7 text-slate-600">
          Understand the clinic workspace, subscription terms and setup process.
        </p>
        {groups.map((group) => (
          <section className="mt-10" key={group.title}>
            <h2 className="text-2xl font-semibold">{group.title}</h2>
            <div className="mt-4 divide-y divide-slate-200 rounded-2xl border border-slate-200">
              {group.items.map((item) => (
                <details className="p-5" key={item.question}>
                  <summary className="cursor-pointer font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">
                    {item.question}
                  </summary>
                  <p className="mt-3 text-sm leading-7 text-slate-600">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </section>
        ))}
        <section className="mt-12 rounded-2xl bg-slate-950 p-6 text-white">
          <h2 className="text-xl font-semibold">Ready to explore?</h2>
          <div className="mt-5 flex flex-wrap gap-4">
            <Link
              className="inline-flex min-h-11 items-center rounded-xl bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800"
              href="/product/pricing"
            >
              Compare plans
            </Link>
            <Link
              className="inline-flex min-h-11 items-center rounded-xl border border-slate-600 px-5 text-sm font-medium"
              href={registrationOpen ? "/register" : "/login"}
            >
              {registrationOpen ? "Create your account" : "Sign in"}
            </Link>
          </div>
          {!registrationOpen && (
            <p className="mt-4 text-sm text-slate-300">
              New clinic registration is not open yet.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
