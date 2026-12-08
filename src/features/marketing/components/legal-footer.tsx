import Link from "next/link";

import { legalPolicies } from "@/features/marketing/lib/legal-policies";

export function LegalFooter() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <nav
        aria-label="Legal policies"
        className="mx-auto flex max-w-6xl flex-wrap gap-4 px-5 py-6 text-sm text-slate-600 sm:px-8"
      >
        {legalPolicies.map((policy) => (
          <Link
            className="hover:text-teal-800 hover:underline"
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
