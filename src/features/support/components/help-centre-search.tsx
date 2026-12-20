"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";

const topics = [
  {
    title: "Signing in",
    detail:
      "Check that you are using your clinic account. Use password recovery if needed. Never share a password, sign-in link or verification code.",
    keywords: "login reset authentication MFA account",
  },
  {
    title: "Subscription and payments",
    detail:
      "Review your subscription status in Billing. If a payment appears pending, do not repeat the payment until its status has been checked.",
    keywords: "trial AutoPay renewal invoice refund cancellation plan",
  },
  {
    title: "Clinic access",
    detail:
      "Ask your clinic owner to review your team membership and permissions. Do not use another team member's account.",
    keywords: "staff invite invitation restrictions role suspended revoked",
  },
  {
    title: "Reporting a technical issue",
    detail:
      "Record the date, time, feature affected and any displayed support reference. Remove patient information and credentials before sharing diagnostics.",
    keywords: "bug error problem support ticket",
  },
  {
    title: "Getting started",
    detail:
      "Your clinic owner can configure dentists, chairs and working hours. You can explore the fictional clinic demo without creating practice records in your real workspace.",
    keywords: "setup onboarding resources tutorials practice training sample",
  },
  {
    title: "Appointments and patient records",
    detail:
      "Use the calendar to review appointment availability before saving. Open the patient directory to find an existing record before creating a new one. Ask your owner if the relevant module is unavailable to your role.",
    keywords: "schedule booking visit duplicate patient clinical",
  },
  {
    title: "Notifications",
    detail:
      "If notifications are enabled for your workspace, use the bell in the header to review them. Open the relevant record or support ticket from your notification, and check your notification preferences where available.",
    keywords: "alerts reminders read unread email bell",
  },
  {
    title: "Protecting patient information",
    detail:
      "Only access records needed for your assigned clinic duties. Do not place patient names, medical information, credentials or payment details into support tickets or this help search.",
    keywords: "privacy security data confidentiality permission",
  },
] as const;

export function HelpCentreSearch({ clinicId }: Readonly<{ clinicId: string }>) {
  const searchId = useId();
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = topics.filter(({ title, detail, keywords }) => {
    const content = `${title} ${detail} ${keywords}`.toLowerCase();
    return terms.every((term) => content.includes(term));
  });
  return (
    <section aria-label="Common questions" className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <label
          htmlFor={searchId}
          className="text-sm font-semibold text-slate-900"
        >
          Search help and common questions
        </label>
        <div className="mt-2 flex gap-2">
          <input
            ref={input}
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Signing in, appointments, payments…"
            className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm focus-visible:ring-2 focus-visible:ring-teal-700"
          />
          {query && (
            <button
              type="button"
              className="min-h-11 rounded-lg px-3 text-sm font-semibold text-teal-800 focus-visible:ring-2 focus-visible:ring-teal-700"
              onClick={() => {
                setQuery("");
                input.current?.focus();
              }}
            >
              Clear
            </button>
          )}
        </div>
        <p role="status" className="mt-3 text-sm text-slate-600">
          {results.length
            ? `${results.length} ${results.length === 1 ? "answer" : "answers"} available`
            : "No answers match this search. Try another keyword or use the support options below."}
        </p>
      </div>
      {results.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {results.map((topic) => (
            <li
              key={topic.title}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <h2 className="font-semibold text-slate-900">{topic.title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {topic.detail}
              </p>
            </li>
          ))}
        </ul>
      )}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-900">Useful links</h2>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium text-teal-800">
          <Link
            prefetch={false}
            className="inline-flex min-h-11 items-center underline focus-visible:ring-2 focus-visible:ring-teal-700"
            href={`/clinic/${clinicId}/billing`}
          >
            Subscription and billing
          </Link>
          <Link
            prefetch={false}
            className="inline-flex min-h-11 items-center underline focus-visible:ring-2 focus-visible:ring-teal-700"
            href="/product/faq"
          >
            Product FAQ
          </Link>
          <Link
            prefetch={false}
            className="inline-flex min-h-11 items-center underline focus-visible:ring-2 focus-visible:ring-teal-700"
            href="/product/demo"
          >
            Explore the fictional clinic
          </Link>
        </div>
      </section>
    </section>
  );
}
