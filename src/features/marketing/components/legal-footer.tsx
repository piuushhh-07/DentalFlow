import Link from "next/link";

import { legalPolicies } from "@/features/marketing/lib/legal-policies";

export function LegalFooter() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <nav
        aria-label="Legal policies"
        className="mx-auto flex max-w-6xl flex-wrap gap-x-4 gap-y-1 px-5 py-6 text-sm text-slate-600 sm:px-8"
      >
        {legalPolicies.map((policy) => (
          <Link
            className="inline-flex min-h-11 items-center hover:text-teal-800 hover:underline"
            href={"/product/legal/" + policy.slug}
            key={policy.slug}
          >
            {policy.title}
          </Link>
        ))}
      </nav>
    </footer>
  );
}
