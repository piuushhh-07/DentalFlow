"use client";

import { useMemo, useState } from "react";

const helpTopics = [
  {
    title: "Dentist and chair",
    text: "Add at least one active dentist and treatment chair. Patient and appointment records are not required.",
  },
  {
    title: "Working hours",
    text: "Working hours are optional. You can configure breaks and closed days later from clinic settings.",
  },
  {
    title: "Team access",
    text: "Only invite staff who need access. Assign the least privilege required and revoke inactive accounts promptly.",
  },
  {
    title: "Billing",
    text: "Review plan limits and subscription status. Do not repeat an unresolved payment or share card or UPI credentials.",
  },
];

export function SetupHelp() {
  const [query, setQuery] = useState("");
  const results = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return normalized
      ? helpTopics.filter((topic) =>
          `${topic.title} ${topic.text}`.toLowerCase().includes(normalized),
        )
      : helpTopics;
  }, [query]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <label className="grid gap-2 text-sm font-semibold text-slate-900">
        Search setup help
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Dentists, billing, staff…"
          className="min-h-11 rounded-lg border border-slate-300 px-3 font-normal"
        />
      </label>
      {results.length === 0 ? (
        <p className="mt-4 text-sm text-slate-600">
          No setup guide matches this search.
        </p>
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {results.map((topic) => (
            <li className="rounded-xl bg-slate-50 p-4" key={topic.title}>
              <h2 className="text-sm font-semibold text-slate-900">
                {topic.title}
              </h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                {topic.text}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
