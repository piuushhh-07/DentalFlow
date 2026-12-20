"use client";

import Link from "next/link";
import { useRef } from "react";
import {
  CalendarClock,
  CreditCard,
  ClipboardList,
  LayoutDashboard,
  Package,
  FlaskConical,
  ShieldAlert,
  Wrench,
  ReceiptText,
  MessageCircle,
  ShieldCheck,
  Stethoscope,
  UsersRound,
  UserRoundPlus,
  Wallet,
  Building2,
  Ellipsis,
} from "lucide-react";

const navigationItems = [
  { label: "Dashboard", icon: LayoutDashboard, href: "", section: "dashboard" },
  {
    label: "Appointments",
    icon: CalendarClock,
    href: "/appointments",
    section: "appointments",
  },
  {
    label: "Patients",
    icon: UsersRound,
    href: "/patients",
    section: "patients",
  },
  { label: "Leads", icon: UserRoundPlus, href: "/leads", section: "leads" },
  {
    label: "Treatments",
    icon: Stethoscope,
    href: "/treatments/catalogue",
    section: "treatments",
  },
  {
    label: "Patient billing",
    icon: CreditCard,
    href: "/billing/patient-ledger",
    section: "billing",
  },
  {
    label: "Follow-ups",
    icon: ClipboardList,
    href: "#follow-up-queue",
    section: null,
  },
  {
    label: "Recalls",
    icon: CalendarClock,
    href: "/recalls",
    section: "recalls",
  },
  {
    label: "Templates",
    icon: MessageCircle,
    href: "/messages/templates",
    section: "templates",
  },
  {
    label: "Reports",
    icon: ClipboardList,
    href: "/reports",
    section: "reports",
  },
  {
    label: "Insurance",
    icon: ShieldCheck,
    href: "/insurance",
    section: "insurance",
  },
  {
    label: "Inventory",
    icon: Package,
    href: "/inventory",
    section: "inventory",
  },
  {
    label: "Dental laboratory",
    icon: FlaskConical,
    href: "/lab",
    section: "lab",
  },
  {
    label: "Sterilisation",
    icon: ShieldAlert,
    href: "/sterilisation",
    section: "sterilisation",
  },
  {
    label: "Equipment",
    icon: Wrench,
    href: "/equipment",
    section: "equipment",
  },
  {
    label: "Finance",
    icon: Wallet,
    href: "/finance/cashbook",
    section: "finance",
  },
  {
    label: "Expenses",
    icon: ReceiptText,
    href: "/expenses",
    section: "expenses",
  },
  {
    label: "Team",
    icon: UserRoundPlus,
    href: "/settings/staff",
    section: "team",
  },
  { label: "Leave", icon: CalendarClock, href: "/hr/leave", section: "leave" },
  {
    label: "Branches",
    icon: Building2,
    href: "/branches",
    section: "branches",
  },
  {
    label: "Help centre",
    icon: MessageCircle,
    href: "/support",
    section: "support",
  },
] as const;

export type NavigationSection = Exclude<
  (typeof navigationItems)[number]["section"],
  null
>;

type AppNavigationProps = Readonly<{
  compact?: boolean;
  clinicId: string;
  activeSection?: NavigationSection;
}>;

const focusClass =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700";
const mobileClass =
  "flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-center text-[11px] font-medium";

export function AppNavigation({
  compact = false,
  clinicId,
  activeSection = "dashboard",
}: AppNavigationProps) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const extraItems = navigationItems.slice(3);
  const activeExtra = extraItems.find((item) => item.section === activeSection);

  function closeMore() {
    if (disclosure.current?.open) {
      disclosure.current.open = false;
      summary.current?.focus();
    }
  }

  function renderItem(item: (typeof navigationItems)[number], primary = false) {
    const { label, icon: Icon, href, section } = item;
    const isActive = section === activeSection;
    return (
      <li key={label} className="min-w-0">
        <Link
          aria-current={isActive ? "page" : undefined}
          className={`${primary ? mobileClass : "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm"} ${focusClass} ${isActive ? "bg-teal-50 font-semibold text-teal-800" : "font-medium text-slate-600 hover:bg-slate-50 hover:text-teal-800"}`}
          href={`/clinic/${clinicId}${href}`}
          onClick={(event) => {
            if (
              !event.metaKey &&
              !event.ctrlKey &&
              !event.shiftKey &&
              !event.altKey
            )
              closeMore();
          }}
        >
          <Icon
            aria-hidden="true"
            className={primary ? "size-5 shrink-0" : "size-[18px] shrink-0"}
          />
          {label}
        </Link>
      </li>
    );
  }

  if (compact) {
    return (
      <nav aria-label="Mobile navigation" className="relative">
        <ul className="grid grid-cols-4 gap-1">
          {navigationItems.slice(0, 3).map((item) => renderItem(item, true))}
          <li className="min-w-0">
            <details
              ref={disclosure}
              onKeyDown={(event) => {
                if (event.key === "Escape" && disclosure.current?.open) {
                  event.preventDefault();
                  closeMore();
                }
              }}
            >
              <summary
                ref={summary}
                className={`${mobileClass} ${focusClass} cursor-pointer list-none [&::-webkit-details-marker]:hidden ${activeExtra ? "bg-teal-50 text-teal-800" : "text-slate-600 hover:bg-slate-50"}`}
              >
                <Ellipsis aria-hidden="true" className="size-5" />
                More
                {activeExtra && (
                  <span className="sr-only">
                    {" "}
                    (current module: {activeExtra.label})
                  </span>
                )}
              </summary>
              <div className="absolute inset-x-0 bottom-full mb-2 max-h-[min(65svh,30rem)] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                <h2 className="px-3 py-2 text-xs font-semibold text-slate-500">
                  More clinic modules
                </h2>
                <ul className="grid grid-cols-1 gap-1 min-[420px]:grid-cols-2 sm:grid-cols-3">
                  {extraItems.map((item) => renderItem(item))}
                </ul>
              </div>
            </details>
          </li>
        </ul>
      </nav>
    );
  }
  return (
    <nav aria-label="Main navigation">
      <h2 className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
        Workspace
      </h2>
      <ul className="space-y-1">
        {navigationItems.map((item) => renderItem(item))}
      </ul>
    </nav>
  );
}
