"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { setupGuidance } from "@/features/onboarding/lib/setup-guidance";
import { setupSteps } from "@/features/onboarding/lib/setup-wizard";

const topics = [
  ...setupSteps.map(({ id, title, description }) => {
    const guide = setupGuidance[id];
    return {
      title,
      text:
        id === "team"
          ? "Invite only authorized staff. Assign the least access needed and revoke inactive accounts promptly."
          : description,
      path: `setup?step=${id}`,
      keywords: [guide.title, ...guide.instructions, guide.note].join(" "),
    };
  }),
  {
    title: "Billing",
    text: "Review plan limits and subscription status. Do not repeat an unresolved payment or share card or UPI credentials.",
    path: "billing",
    keywords: "trial AutoPay renewal cancellation",
  },
];

export function SetupHelp({ clinicId }: { clinicId: string }) {
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const terms = query.trim().toLowerCase().split(/\s+/);
  const results = topics.filter(({ title, text, keywords }) => {
    const content = `${title} ${text} ${keywords}`.toLowerCase();
    return terms.every((term) => content.includes(term));
  });

  return (
    <section
      aria-label="Setup help"
      className="rounded-2xl border border-slate-200 bg-white p-5"
    >
      <label
        htmlFor="setup-search"
        className="text-sm font-semibold text-slate-900"
      >
        Search setup help
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="setup-search"
          type="search"
          ref={input}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Dentists, billing, staff…"
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 focus-visible:ring-2 focus-visible:ring-teal-700"
        />
        {query && (
          <button
            type="button"
            className="min-h-11 px-2 text-sm font-semibold text-teal-800"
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
        {results.length === 0
          ? "No setup guide matches this search. Try a different keyword."
          : `${results.length} ${results.length === 1 ? "guide" : "guides"} available`}
      </p>
      {results.length > 0 && (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {results.map((topic) => (
            <li key={topic.title}>
              <Link
                prefetch={false}
                className="block h-full rounded-xl bg-slate-50 p-4 hover:bg-teal-50 focus-visible:ring-2 focus-visible:ring-teal-700"
                href={`/clinic/${clinicId}/${topic.path}`}
              >
                <h2 className="text-sm font-semibold text-teal-800 underline underline-offset-4">
                  {topic.title}
                </h2>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  {topic.text}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <nav
        aria-label="More help"
        className="mt-4 flex flex-wrap gap-x-5 text-sm font-semibold text-teal-800"
      >
        <Link prefetch={false} className="py-3 underline" href="/product/demo">
          Explore the fictional clinic
        </Link>
        <Link prefetch={false} className="py-3 underline" href="/product/faq">
          Product FAQ
        </Link>
        <Link
          prefetch={false}
          className="py-3 underline"
          href={`/clinic/${clinicId}/support`}
        >
          Clinic support
        </Link>
      </nav>
    </section>
  );
}
