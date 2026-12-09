import Link from "next/link";
import { HeartHandshake } from "lucide-react";

const links = [
  { href: "/product", label: "Overview" },
  { href: "/product/features", label: "Features" },
  { href: "/product/pricing", label: "Pricing" },
  { href: "/product/demo", label: "Demo" },
  { href: "/product/faq", label: "FAQ" },
  { href: "/product/contact", label: "Contact" },
  { href: "/login", label: "Sign in" },
];

function NavigationLinks({ currentPath }: { currentPath: string }) {
  return links.map(({ href, label }) => (
    <Link
      aria-current={href === currentPath ? "page" : undefined}
      className="flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 aria-[current=page]:bg-teal-50 aria-[current=page]:text-teal-900"
      href={href}
      key={href}
    >
      {label}
    </Link>
  ));
}

export function MarketingHeader({ currentPath }: { currentPath: string }) {
  return (
    <header className="border-b border-slate-200 bg-white text-slate-900">
      <a
        className="sr-only focus:not-sr-only focus:inline-block focus:p-3"
        href="#marketing-main"
      >
        Skip to content
      </a>
      <div className="mx-auto max-w-6xl px-4 py-3 sm:px-8">
        <div className="flex items-center justify-between gap-3">
          <Link
            className="flex min-h-11 items-center gap-2 text-lg font-semibold"
            href="/product"
          >
            <HeartHandshake
              aria-hidden="true"
              className="size-8 shrink-0 rounded-lg bg-teal-700 p-1.5 text-white"
            />
            DentalFlow
          </Link>
          <nav
            aria-label="Product navigation"
            className="hidden items-center gap-1 lg:flex"
          >
            <NavigationLinks currentPath={currentPath} />
          </nav>
          <details className="relative lg:hidden">
            <summary className="min-h-11 cursor-pointer rounded-lg border border-slate-300 px-3 py-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">
              Menu
            </summary>
            <nav
              aria-label="Mobile product navigation"
              className="absolute right-0 z-20 mt-2 w-48 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-2 shadow-lg"
            >
              <NavigationLinks currentPath={currentPath} />
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
