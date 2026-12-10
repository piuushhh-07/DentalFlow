import Link from "next/link";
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
} from "lucide-react";

const navigationGroups = [
  {
    label: "Workspace",
    items: [
      { label: "Dashboard", icon: LayoutDashboard, href: "" },
      { label: "Appointments", icon: CalendarClock, href: "appointments" },
      { label: "Patients", icon: UsersRound, href: "patients" },
      { label: "Leads", icon: UserRoundPlus, href: "leads" },
      { label: "Treatments", icon: Stethoscope, href: "treatments/catalogue" },
      {
        label: "Patient billing",
        icon: CreditCard,
        href: "billing/patient-ledger",
      },
      { label: "Follow-ups", icon: ClipboardList, href: "#follow-up-queue" },
      { label: "Recalls", icon: CalendarClock },
      { label: "Templates", icon: MessageCircle, href: "messages/templates" },
      { label: "Reports", icon: ClipboardList, href: "reports" },
      { label: "Insurance", icon: ShieldCheck, href: "insurance" },
      { label: "Inventory", icon: Package, href: "inventory" },
      { label: "Dental laboratory", icon: FlaskConical, href: "lab" },
      { label: "Sterilisation", icon: ShieldAlert, href: "sterilisation" },
      { label: "Equipment", icon: Wrench, href: "equipment" },
      { label: "Finance", icon: Wallet, href: "finance/cashbook" },
      { label: "Expenses", icon: ReceiptText, href: "expenses" },
      { label: "Team", icon: UserRoundPlus, href: "settings/staff" },
      { label: "Leave", icon: CalendarClock, href: "hr/leave" },
      { label: "Branches", icon: Building2, href: "branches" },
      { label: "Help centre", icon: MessageCircle, href: "support" },
    ],
  },
];

type AppNavigationProps = Readonly<{
  compact?: boolean;
  clinicId: string;
  activeSection?:
    | "dashboard"
    | "appointments"
    | "patients"
    | "leads"
    | "treatments"
    | "billing"
    | "recalls"
    | "templates"
    | "reports"
    | "insurance"
    | "inventory"
    | "lab"
    | "sterilisation"
    | "equipment"
    | "expenses"
    | "finance"
    | "team"
    | "leave"
    | "branches"
    | "support";
}>;

export function AppNavigation({
  compact = false,
  clinicId,
  activeSection = "dashboard",
}: AppNavigationProps) {
  const groups = compact ? [navigationGroups[0]] : navigationGroups;

  return (
    <nav
      aria-label={compact ? "Mobile navigation" : "Main navigation"}
      className={compact ? "" : "space-y-7"}
    >
      {groups.map((group) => (
        <section key={group.label}>
          {!compact && (
            <h2 className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              {group.label}
            </h2>
          )}
          <ul
            className={
              compact
                ? "flex min-w-max items-center justify-around gap-1"
                : "space-y-1"
            }
          >
            {group.items.map(({ label, icon: Icon, href }) => {
              const isActive =
                (label === "Dashboard" && activeSection === "dashboard") ||
                (label === "Appointments" &&
                  activeSection === "appointments") ||
                (label === "Patients" && activeSection === "patients") ||
                (label === "Leads" && activeSection === "leads") ||
                (label === "Treatments" && activeSection === "treatments") ||
                (label === "Patient billing" && activeSection === "billing") ||
                (label === "Recalls" && activeSection === "recalls") ||
                (label === "Templates" && activeSection === "templates") ||
                (label === "Reports" && activeSection === "reports") ||
                (label === "Insurance" && activeSection === "insurance") ||
                (label === "Inventory" && activeSection === "inventory") ||
                (label === "Dental laboratory" && activeSection === "lab") ||
                (label === "Sterilisation" &&
                  activeSection === "sterilisation") ||
                (label === "Equipment" && activeSection === "equipment") ||
                (label === "Expenses" && activeSection === "expenses") ||
                (label === "Finance" && activeSection === "finance") ||
                (label === "Team" && activeSection === "team") ||
                (label === "Leave" && activeSection === "leave") ||
                (label === "Branches" && activeSection === "branches") ||
                (label === "Help centre" && activeSection === "support");

              const destination =
                label === "Recalls"
                  ? "/recalls"
                  : label === "Templates"
                    ? "/messages/templates"
                    : label === "Insurance"
                      ? "/insurance"
                      : label === "Reports"
                        ? "/reports"
                        : label === "Appointments"
                          ? "/appointments"
                          : label === "Leads"
                            ? "/leads"
                            : label === "Treatments"
                              ? "/treatments/catalogue"
                              : label === "Patient billing"
                                ? "/billing/patient-ledger"
                                : label === "Dental laboratory"
                                  ? "/lab"
                                  : label === "Sterilisation"
                                    ? "/sterilisation"
                                    : label === "Equipment"
                                      ? "/equipment"
                                      : label === "Finance"
                                        ? "/finance/cashbook"
                                        : label === "Expenses"
                                          ? "/expenses"
                                          : label === "Team"
                                            ? "/settings/staff"
                                            : label === "Leave"
                                              ? "/hr/leave"
                                              : "";

              return (
                <li key={label}>
                  {isActive ? (
                    <Link
                      aria-current="page"
                      className={
                        compact
                          ? "flex min-w-[72px] flex-col items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold text-teal-800"
                          : "flex min-h-10 items-center gap-3 rounded-lg bg-teal-50 px-3 text-sm font-semibold text-teal-800"
                      }
                      href={`/clinic/${clinicId}${label === "Help centre" ? "/support" : destination}`}
                    >
                      <Icon
                        aria-hidden="true"
                        className={compact ? "size-5" : "size-[18px]"}
                      />
                      {label}
                    </Link>
                  ) : href !== undefined ? (
                    <Link
                      className={
                        compact
                          ? "flex min-w-[72px] flex-col items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-medium text-slate-500 hover:bg-slate-50 hover:text-teal-800"
                          : "flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-teal-800"
                      }
                      href={
                        href.startsWith("#")
                          ? `/clinic/${clinicId}${href}`
                          : href
                            ? `/clinic/${clinicId}/${href}`
                            : `/clinic/${clinicId}`
                      }
                    >
                      <Icon
                        aria-hidden="true"
                        className={compact ? "size-5" : "size-[18px]"}
                      />
                      {label}
                    </Link>
                  ) : label === "Recalls" ? (
                    <Link
                      className={
                        compact
                          ? "flex min-w-[72px] flex-col items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-medium text-slate-500 hover:bg-slate-50 hover:text-teal-800"
                          : "flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-teal-800"
                      }
                      href={`/clinic/${clinicId}/recalls`}
                    >
                      <Icon
                        aria-hidden="true"
                        className={compact ? "size-5" : "size-[18px]"}
                      />
                      {label}
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}
