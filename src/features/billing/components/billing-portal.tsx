"use client";

import { useRouter } from "next/navigation";
import {
  canReplaceExpiredBillingGrace,
  hasBillingGracePeriodExpired,
} from "@/features/billing/lib/billing-validation";
import {
  buildTrialConsent,
  trialAuthorizationDeadline,
  type TrialConsent,
} from "@/features/billing/lib/trial-consent";
import { DENTALFLOW_COMMERCIAL_PLANS } from "@/features/billing/lib/billing-commercial-plans";
import { useEffect, useState } from "react";

import {
  startBillingTrialAction,
  refreshTrialAuthorizationAction,
  cancelBillingSubscriptionAction,
  startBillingCheckoutAction,
  scheduleBillingPlanChangeAction,
} from "@/features/billing/actions";

import {
  annualPlanSavings,
  planComparisonValue,
  selectBillingInterval,
} from "@/features/billing/lib/plan-selection";

type BillingPlan = Readonly<{
  id: string;
  code: string;
  version: number;
  displayName: string;
  description: string | null;
  currency: string;
  amountMinor: number;
  interval: "MONTH" | "YEAR";
  intervalCount: number;
  entitlements: unknown;
}>;

type BillingPortalData = Readonly<{
  status: string;
  checkoutUrl: string | null;
  providerLinked: boolean;
  checkoutUnsent: boolean;
  checkoutExpiresAt: Date | null;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
  graceUntil: Date | null;
  cancelAtPeriodEnd: boolean;
  pendingPlanChangeAt: Date | null;
  pendingPlanVersion: Readonly<{ displayName: string }> | null;
  planVersion: Readonly<{
    id: string;
    displayName: string;
    code: string;
    version: number;
    currency: string;
    amountMinor: number;
    interval: "MONTH" | "YEAR";
    intervalCount: number;
    entitlements: unknown;
  }>;
  payments: readonly Readonly<{
    id: string;
    amountMinor: number;
    currency: string;
    status: string;
    paidAt: Date | null;
    createdAt: Date;
  }>[];
}>;

type BillingUsage = Readonly<{
  patients: number;
  dentists: number;
  staff: number;
}>;

type BillingPortalProps = Readonly<{
  serverNow: number;
  clinicId: string;
  checkoutAvailable: boolean;
  offerTrial: boolean;
  autoPayEnabled: boolean;
  canManageBilling: boolean;
  plans: readonly BillingPlan[];
  subscription: BillingPortalData | null;
  usage: BillingUsage;
  paymentSummary: Readonly<{
    label: string;
    detail: string;
    date: Date | null;
    amountMinor: number | null;
    currency: string;
  }> | null;
}>;

type PlanEntitlements = Readonly<{
  maxPatients?: number | null;
  maxMonthlyAppointments?: number | null;
  maxDentists?: number | null;
  maxStaff?: number | null;
  maxBranches?: number | null;
  features?: Readonly<Record<string, boolean | undefined>>;
}>;

const FEATURE_LABELS = [
  ["fullInsuranceClaims", "Insurance claims & pre-authorisation"],
  ["inventoryManagement", "Inventory & procurement"],
  ["dentalLabManagement", "Dental laboratory management"],
  ["expenseManagement", "Clinic expense tracking"],
  ["advancedPermissions", "Advanced staff permissions"],
  ["publicBooking", "Online appointment booking"],
  ["advancedReports", "Advanced clinic reports"],
  ["sterilisationTracking", "Sterilisation & infection-control logs"],
  ["equipmentManagement", "Equipment & maintenance records"],
  ["multiBranchManagement", "Multi-branch management"],
  ["consolidatedFinance", "Consolidated branch finances"],
  ["interBranchTransfers", "Inter-branch stock transfers"],
] as const;

function readPlanEntitlements(value: unknown): PlanEntitlements {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record = value as Record<string, unknown>;
  const rawFeatures = record.features;
  const features =
    rawFeatures &&
    typeof rawFeatures === "object" &&
    !Array.isArray(rawFeatures)
      ? (rawFeatures as Record<string, boolean | undefined>)
      : undefined;

  return {
    maxPatients:
      typeof record.maxPatients === "number" ? record.maxPatients : null,
    maxMonthlyAppointments:
      typeof record.maxMonthlyAppointments === "number"
        ? record.maxMonthlyAppointments
        : null,
    maxDentists:
      typeof record.maxDentists === "number" ? record.maxDentists : null,
    maxStaff: typeof record.maxStaff === "number" ? record.maxStaff : null,
    maxBranches:
      typeof record.maxBranches === "number" ? record.maxBranches : null,
    features,
  };
}

function PlanEntitlementSummary({ entitlements }: { entitlements: unknown }) {
  const parsed = readPlanEntitlements(entitlements);
  const limits = [
    ["Patients", parsed.maxPatients],
    ["Appointments / month", parsed.maxMonthlyAppointments],
    ["Dentists", parsed.maxDentists],
    ["Staff seats", parsed.maxStaff],
    ["Branches", parsed.maxBranches],
  ].filter((entry) => entry[1] !== null && entry[1] !== undefined);
  const featureRows = FEATURE_LABELS.map(([key, label]) => ({
    key,
    label,
    enabled: parsed.features?.[key] === true,
  }));

  return (
    <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
      {limits.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Plan limits
          </h4>
          <dl className="mt-2 grid gap-y-2 text-sm">
            {limits.map(([label, value]) => (
              <div className="flex justify-between gap-2" key={String(label)}>
                <dt className="text-slate-600">{label}</dt>
                <dd className="font-semibold tabular-nums text-slate-900">
                  {Number(value).toLocaleString("en-IN")}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Additional modules
        </h4>
        <ul className="mt-2 grid gap-2 text-sm">
          {featureRows.map((feature) => (
            <li
              className={
                feature.enabled
                  ? "flex items-start gap-2 text-slate-700"
                  : "flex items-start gap-2 text-slate-400"
              }
              key={feature.key}
            >
              <span
                aria-hidden="true"
                className={
                  feature.enabled
                    ? "font-bold text-teal-700"
                    : "font-medium text-slate-400"
                }
              >
                {feature.enabled ? "✓" : "—"}
              </span>
              {feature.label}
              <span className="sr-only">
                {feature.enabled ? " included" : " not included"}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function PlanComparison({ plans }: { plans: readonly BillingPlan[] }) {
  const limits = [
    ["maxPatients", "Patient records"],
    ["maxDentists", "Dentists"],
    ["maxStaff", "Staff seats"],
    ["maxMonthlyAppointments", "Appointments / month"],
    ["maxBranches", "Branches"],
  ] as const;

  return (
    <details className="mt-6 rounded-xl border border-slate-200 bg-white p-4">
      <summary className="cursor-pointer text-sm font-semibold text-slate-900">
        Compare plan limits and included modules
      </summary>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[540px] text-left text-sm">
          <caption className="sr-only">
            Comparison of plans for the selected billing frequency
          </caption>
          <thead>
            <tr className="border-b border-slate-200">
              <th scope="col" className="p-3 text-slate-600">
                Feature
              </th>
              {plans.map((plan) => (
                <th key={plan.id} scope="col" className="p-3 text-slate-900">
                  {plan.displayName}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              ...limits.map(([key, label]) => ({
                key,
                label,
                kind: "limit" as const,
              })),
              ...FEATURE_LABELS.map(([key, label]) => ({
                key,
                label,
                kind: "feature" as const,
              })),
            ].map(({ key, label, kind }) => (
              <tr key={key} className="border-b border-slate-100">
                <th scope="row" className="p-3 font-medium text-slate-700">
                  {label}
                </th>
                {plans.map((plan) => (
                  <td key={plan.id} className="p-3 text-slate-700">
                    {planComparisonValue(plan.entitlements, key, kind)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Limits and module access reflect the configured subscription plans.
      </p>
    </details>
  );
}

function UsageSummary({
  usage,
  subscription,
}: {
  usage: BillingUsage;
  subscription: BillingPortalData | null;
}) {
  const limits = subscription
    ? readPlanEntitlements(subscription.planVersion.entitlements)
    : {};
  const rows = [
    {
      label: "Patient records",
      used: usage.patients,
      limit: limits.maxPatients,
    },
    {
      label: "Active dentists",
      used: usage.dentists,
      limit: limits.maxDentists,
    },
    { label: "Staff seats", used: usage.staff, limit: limits.maxStaff },
  ];

  return (
    <section
      aria-labelledby="billing-usage-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
    >
      <h2
        id="billing-usage-heading"
        className="text-base font-semibold text-slate-900"
      >
        Current clinic usage
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Live counts from this clinic. Limits are applied by the server when new
        records or team members are added.
      </p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-3">
        {rows.map((row) => (
          <div key={row.label} className="rounded-lg bg-slate-50 px-4 py-3">
            <dt className="text-sm text-slate-600">{row.label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
              {row.used.toLocaleString("en-IN")}
              <span className="ml-1 text-sm font-normal text-slate-500">
                /{" "}
                {row.limit == null
                  ? "No limit"
                  : row.limit.toLocaleString("en-IN")}
              </span>
            </dd>
            {row.limit != null && row.limit > 0 && (
              <div className="mt-3">
                <progress
                  aria-label={row.label + " usage"}
                  className="h-2 w-full overflow-hidden rounded-full accent-teal-700"
                  max={row.limit}
                  value={Math.min(row.used, row.limit)}
                />
                <p className="mt-1 text-xs text-slate-600">
                  {row.used >= row.limit
                    ? "Plan limit reached"
                    : `${(row.limit - row.used).toLocaleString("en-IN")} remaining`}
                </p>
              </div>
            )}
          </div>
        ))}
      </dl>
    </section>
  );
}

function formatPrice(amountMinor: number, currency: string): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amountMinor / 100);
}

function formatDate(date: Date | null): string | null {
  return date
    ? new Intl.DateTimeFormat("en-IN", {
        dateStyle: "medium",
        timeZone: "Asia/Kolkata",
      }).format(date)
    : null;
}

function formatDateTime(timestamp: number): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(timestamp);
}

function humanizeStatus(status: string): string {
  return status.toLowerCase().replaceAll("_", " ");
}

function timeLeft(deadline: number, now: number) {
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

export function BillingPortal({
  serverNow,
  clinicId,
  canManageBilling,
  checkoutAvailable,
  offerTrial,
  autoPayEnabled,
  plans,
  subscription,
  usage,
  paymentSummary,
}: BillingPortalProps) {
  const [isPending, setIsPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clock, setClock] = useState(serverNow);
  const [confirmCancellation, setConfirmCancellation] = useState(false);
  const [trialConsent, setTrialConsent] = useState<TrialConsent | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [couponCode, setCouponCode] = useState("");

  const [interval, setInterval] = useState<BillingPlan["interval"]>(
    subscription?.planVersion.interval ?? "MONTH",
  );
  const router = useRouter();
  const now = Math.max(serverNow, clock);
  const checkoutDeadline = subscription?.checkoutExpiresAt?.getTime();
  const checkoutExpired = checkoutDeadline != null && checkoutDeadline <= now;
  const termsExpired = Boolean(
    trialConsent && trialConsent.checkoutExpiresAt <= now,
  );
  const deadline = trialConsent?.checkoutExpiresAt ?? checkoutDeadline;
  const countingDown = Boolean(
    trialConsent ||
    (subscription?.status === "CHECKOUT_PENDING" && subscription.trialEndsAt),
  );
  const ticking =
    deadline != null &&
    deadline > now &&
    (trialConsent ||
      ["CHECKOUT_PENDING", "PAST_DUE", "GRACE_PERIOD"].includes(
        subscription?.status ?? "",
      ));
  useEffect(() => {
    if (!ticking || deadline == null) return;
    const update = () => setClock(Date.now());
    const timer = window.setTimeout(
      update,
      Math.min(
        countingDown ? 1000 : 86_400_000,
        Math.max(1, deadline - Date.now()),
      ),
    );
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [ticking, deadline, countingDown, clock]);
  const cards = plans.map((plan) => ({
    ...plan,
    purchasable: checkoutAvailable,
    trial:
      checkoutAvailable &&
      offerTrial &&
      DENTALFLOW_COMMERCIAL_PLANS.some((entry) => entry.code === plan.code),
  }));
  const selection = selectBillingInterval(cards, interval);

  async function refreshAuthorization() {
    setError(null);
    setNotice(null);
    const reconcileExpired = checkoutExpired && subscription?.providerLinked;
    if (
      autoPayEnabled &&
      (reconcileExpired || (subscription?.trialEndsAt && !checkoutExpired))
    ) {
      setIsPending(true);
      try {
        const confirmed = await refreshTrialAuthorizationAction(
          clinicId,
          reconcileExpired ? "expired" : "authorization",
        );
        if (!confirmed)
          setNotice(
            reconcileExpired
              ? "Expired reservation could not be safely reconciled. Contact support."
              : "Authorization is still unconfirmed. Check the billing status below before trying again.",
          );
      } catch {
        setError(
          "Could not check authorization. Refresh billing to try again.",
        );
      } finally {
        setIsPending(false);
      }
    }
    router.refresh();
  }

  async function beginTrial(consent: TrialConsent) {
    if (Date.now() >= consent.checkoutExpiresAt) {
      setClock(Date.now());
      return;
    }
    setIsPending(true);
    setError(null);
    setNotice(null);
    try {
      const result = await startBillingTrialAction(
        clinicId,
        consent,
        couponCode.trim() || undefined,
      );
      if (result.error) setError(result.error);
      else {
        setTrialConsent(null);
        setAccepted(false);
        router.refresh();
      }
    } catch {
      setError(
        "We couldn’t connect to billing. Refresh the page and try again.",
      );
    } finally {
      setIsPending(false);
    }
  }

  async function beginCheckout(planVersionId: string) {
    setIsPending(true);
    setNotice(null);
    setError(null);
    try {
      const result = await startBillingCheckoutAction(
        clinicId,
        planVersionId,
        couponCode.trim() || undefined,
      );
      if (!result.error) router.refresh();
      setError(result.error ?? null);
      setNotice(result.success ?? null);
    } catch {
      setError("We couldn't connect to billing. Please try again.");
    } finally {
      setIsPending(false);
    }
  }

  async function schedulePlanChange(planVersionId: string) {
    setIsPending(true);
    setNotice(null);
    setError(null);
    try {
      const result = await scheduleBillingPlanChangeAction(
        clinicId,
        planVersionId,
      );
      setError(result.error ?? null);
      setNotice(result.success ?? null);
    } catch {
      setError("We couldn't schedule the plan change. Please try again.");
    } finally {
      setIsPending(false);
    }
  }

  async function cancelSubscription() {
    setIsPending(true);
    setNotice(null);
    setError(null);
    try {
      const result = await cancelBillingSubscriptionAction(clinicId);
      setError(result.error ?? null);
      setNotice(result.success ?? null);
      setConfirmCancellation(false);
      if (!result.error) router.refresh();
    } catch {
      setError("We couldn't connect to billing. Please try again.");
    } finally {
      setIsPending(false);
    }
  }

  const canRequestCancellation = Boolean(
    canManageBilling &&
    subscription?.providerLinked &&
    !subscription.cancelAtPeriodEnd &&
    !["CANCELLED", "EXPIRED", "FAILED"].includes(subscription.status),
  );

  const graceExpired = Boolean(
    subscription && hasBillingGracePeriodExpired(subscription, new Date(now)),
  );
  const canStart =
    !subscription ||
    ["CANCELLED", "EXPIRED", "FAILED"].includes(subscription.status) ||
    (subscription.status === "CHECKOUT_PENDING" &&
      checkoutExpired &&
      subscription.checkoutUnsent) ||
    canReplaceExpiredBillingGrace(subscription, new Date(now));
  const canChange =
    subscription?.status === "ACTIVE" &&
    !subscription.cancelAtPeriodEnd &&
    !subscription.pendingPlanVersion;
  const displayPlans = selection.plans.map((plan) => ({
    ...plan,
    savings: plan.purchasable ? annualPlanSavings(plan, plans) : null,
    current: !canStart && plan.code === subscription?.planVersion.code,
  }));

  return (
    <div className="space-y-6">
      {(error || notice) && (
        <div
          aria-live="polite"
          className={
            error
              ? "rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              : "rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          }
          role={error ? "alert" : "status"}
        >
          {error ?? notice}
        </div>
      )}

      {canManageBilling && !checkoutAvailable && (
        <p
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          Checkout and plan changes are temporarily unavailable. You can still
          review plans and billing history. Contact support for help.
        </p>
      )}

      {!canManageBilling && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Your clinic subscription is managed by the clinic owner. Ask the owner
          to complete or update payment to restore workspace access.
        </p>
      )}

      {subscription && (
        <UsageSummary usage={usage} subscription={subscription} />
      )}

      {subscription?.status === "CHECKOUT_PENDING" &&
        canManageBilling &&
        checkoutAvailable && (
          <section
            aria-labelledby="authorization-heading"
            className="rounded-xl border border-teal-200 bg-teal-50 p-5"
          >
            <h2
              id="authorization-heading"
              className="font-semibold text-teal-950"
            >
              {checkoutExpired
                ? "Checkout expired"
                : "Complete your subscription"}
            </h2>
            {checkoutExpired ? (
              <div
                role="status"
                className="mt-2 space-y-2 text-sm leading-6 text-teal-900"
              >
                <p>
                  {subscription.checkoutUnsent
                    ? "This reservation was never sent to Razorpay. You can choose a paid plan below."
                    : "Close the old Razorpay tab. Refresh the status here before taking any further action. If it stays pending, contact support."}
                </p>
                {subscription.trialEndsAt && (
                  <p>
                    The trial reservation cannot be reused. Your clinic data is
                    preserved.
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-2 space-y-2 text-sm leading-6 text-teal-900">
                {checkoutDeadline != null && (
                  <p className="font-semibold">
                    Complete by {formatDateTime(checkoutDeadline)} IST
                    {subscription.trialEndsAt && (
                      <span
                        role="timer"
                        className="ml-2 inline-block rounded-md bg-white px-2 tabular-nums"
                      >
                        {timeLeft(checkoutDeadline, now)} left
                      </span>
                    )}
                  </p>
                )}
                <p>
                  Complete checkout in Razorpay, then come back and refresh
                  authorization status before the deadline. Access requires
                  provider confirmation.
                </p>
                {autoPayEnabled && subscription.trialEndsAt && (
                  <p>
                    Test Mode only. Use a Razorpay subscription test card. Never
                    use a real card or scan a UPI code. The ₹5 verification is
                    separate from the plan fee.
                  </p>
                )}
              </div>
            )}
            <button
              type="button"
              disabled={isPending}
              onClick={() => void refreshAuthorization()}
              className="mt-3 min-h-10 rounded-md border border-teal-700 bg-white px-4 text-sm font-semibold text-teal-900 disabled:opacity-60"
            >
              Refresh authorization status
            </button>
          </section>
        )}

      {subscription && (
        <section
          aria-labelledby="current-subscription-heading"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
                Current subscription
              </p>
              <h2
                className="mt-1 text-xl font-semibold text-slate-900"
                id="current-subscription-heading"
              >
                {subscription.planVersion.displayName}
              </h2>
              <p className="mt-1 text-sm capitalize text-slate-600">
                {humanizeStatus(subscription.status)}
                {subscription.cancelAtPeriodEnd
                  ? " · cancellation scheduled"
                  : ""}
              </p>
            </div>
            <p className="text-lg font-semibold text-slate-900">
              {formatPrice(
                subscription.planVersion.amountMinor,
                subscription.planVersion.currency,
              )}
              <span className="ml-1 text-sm font-normal text-slate-500">
                / {subscription.planVersion.intervalCount}{" "}
                {subscription.planVersion.interval.toLowerCase()}
                {subscription.planVersion.intervalCount > 1 ? "s" : ""}
              </span>
            </p>
          </div>

          {paymentSummary &&
            subscription.status !== "CHECKOUT_PENDING" &&
            canManageBilling && (
              <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm font-semibold text-slate-900">
                  {paymentSummary.label}
                </p>
                {paymentSummary.amountMinor !== null && (
                  <p className="mt-1 text-xl font-semibold text-slate-900">
                    {formatPrice(
                      paymentSummary.amountMinor,
                      paymentSummary.currency,
                    )}
                  </p>
                )}
                {paymentSummary.date && (
                  <p className="mt-1 text-sm text-slate-700">
                    {formatDateTime(+paymentSummary.date)} IST
                  </p>
                )}
                <p className="mt-2 text-sm text-slate-600">
                  {paymentSummary.detail}
                </p>
                <button
                  type="button"
                  className="mt-3 min-h-10 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-100"
                  onClick={() => router.refresh()}
                >
                  Refresh billing status
                </button>
              </div>
            )}

          <dl className="mt-5 grid gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2">
            {subscription.status === "TRIALING" && subscription.trialEndsAt && (
              <div>
                <dt className="text-slate-500">Trial ends</dt>
                <dd className="mt-1 font-medium text-slate-800">
                  {formatDateTime(+subscription.trialEndsAt)} IST
                </dd>
              </div>
            )}
            {subscription.currentPeriodEnd && (
              <div>
                <dt className="text-slate-500">Current period ends</dt>
                <dd className="mt-1 font-medium text-slate-800">
                  {formatDate(subscription.currentPeriodEnd)}
                </dd>
              </div>
            )}
            {subscription.graceUntil && (
              <div>
                <dt className="text-slate-500">Grace period ends</dt>
                <dd className="mt-1 font-medium text-slate-800">
                  {formatDate(subscription.graceUntil)}
                </dd>
              </div>
            )}
          </dl>

          {subscription.pendingPlanVersion &&
            subscription.pendingPlanChangeAt && (
              <p className="mt-4 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900">
                Change request for {subscription.pendingPlanVersion.displayName}{" "}
                is awaiting provider confirmation. Your current plan remains
                active until the change is verified.
              </p>
            )}
          <PlanEntitlementSummary
            entitlements={subscription.planVersion.entitlements}
          />

          {canManageBilling &&
            checkoutAvailable &&
            subscription.checkoutUrl &&
            !checkoutExpired &&
            ["CHECKOUT_PENDING", "PAST_DUE", "GRACE_PERIOD"].includes(
              subscription.status,
            ) && (
              <a
                className="mt-5 inline-flex min-h-10 items-center justify-center rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
                onClick={(event) => {
                  if (
                    checkoutDeadline != null &&
                    checkoutDeadline <= Date.now()
                  ) {
                    event.preventDefault();
                    setClock(Date.now());
                  }
                }}
                href={subscription.checkoutUrl}
                rel="noreferrer"
                target="_blank"
              >
                Continue provider checkout
              </a>
            )}
          {checkoutAvailable &&
            autoPayEnabled &&
            canManageBilling &&
            subscription.status === "CHECKOUT_PENDING" &&
            subscription.trialEndsAt &&
            subscription.checkoutExpiresAt &&
            !checkoutExpired &&
            !subscription.checkoutUrl && (
              <button
                type="button"
                disabled={isPending}
                className="mt-4 min-h-11 rounded-lg bg-teal-700 px-4 text-white disabled:opacity-60"
                onClick={() =>
                  void beginTrial(
                    buildTrialConsent(
                      subscription.planVersion,
                      +subscription.checkoutExpiresAt!,
                    ),
                  )
                }
              >
                Resume reserved AutoPay checkout
              </button>
            )}
          {canManageBilling && graceExpired && !subscription.checkoutUnsent && (
            <p className="mt-4 text-sm text-amber-800">
              Your grace period has ended. Resolve the existing provider
              subscription or confirm cancellation before selecting another
              plan. Contact support if its status remains unresolved.
            </p>
          )}
          {checkoutExpired &&
            ["PAST_DUE", "GRACE_PERIOD"].includes(subscription.status) && (
              <p className="mt-4 text-sm text-amber-800">
                The checkout link has expired. Contact support for help updating
                your payment method.
              </p>
            )}

          {canRequestCancellation && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              {confirmCancellation ? (
                <div className="space-y-3">
                  <p className="text-sm text-slate-700">
                    Unpaid provider-backed trials are cancelled immediately when
                    the provider confirms cancellation. Paid subscriptions
                    normally end at the end of the current billing period.
                    Existing clinical records are retained.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      className="inline-flex min-h-10 items-center justify-center rounded-md bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                      disabled={isPending}
                      onClick={() => void cancelSubscription()}
                      type="button"
                    >
                      {isPending ? "Requesting…" : "Confirm cancellation"}
                    </button>
                    <button
                      className="min-h-10 rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                      onClick={() => setConfirmCancellation(false)}
                      type="button"
                    >
                      Keep subscription
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  className="min-h-10 rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  disabled={isPending}
                  onClick={() => setConfirmCancellation(true)}
                  type="button"
                >
                  Cancel subscription
                </button>
              )}
            </div>
          )}

          <h3 className="mt-6 border-t border-slate-100 pt-5 text-sm font-semibold text-slate-900">
            Recent billing records
          </h3>
          {subscription.payments.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              No subscription payments have been recorded yet.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {subscription.payments.map((payment) => (
                <li
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                  key={payment.id}
                >
                  <span className="capitalize text-slate-700">
                    {humanizeStatus(payment.status)}
                    {payment.paidAt
                      ? ` · ${formatDate(payment.paidAt)}`
                      : ` · ${formatDate(payment.createdAt)}`}
                  </span>
                  <span className="font-medium text-slate-900">
                    {formatPrice(payment.amountMinor, payment.currency)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {(canStart || plans.length > 0) && (
        <section
          aria-labelledby="available-plans-heading"
          className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-7"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2
                id="available-plans-heading"
                className="text-2xl font-semibold tracking-tight text-slate-900"
              >
                {canStart ? "Choose your clinic plan" : "Compare clinic plans"}
              </h2>
              <p className="mt-2 max-w-lg text-sm leading-6 text-slate-600">
                {!checkoutAvailable
                  ? "Compare subscription pricing and capacity for your clinic."
                  : offerTrial
                    ? "Authorize recurring payments with Razorpay to start a free trial. Your first subscription charge is scheduled at least seven days after authorization."
                    : canStart
                      ? "Payment is due at checkout. Clinic access starts after verified payment."
                      : subscription?.status === "TRIALING" &&
                          !subscription.providerLinked
                        ? "Compare upgrade options now. After your free trial ends, return here to choose a paid plan. Nothing will be charged automatically."
                        : subscription?.status === "CHECKOUT_PENDING"
                          ? "Check your existing reservation before choosing another plan."
                          : "Plan changes take effect at the end of the current billing period."}
              </p>
            </div>
            {selection.intervals.length > 1 && (
              <div
                role="group"
                aria-label="Billing frequency"
                className="inline-flex rounded-full border border-slate-200 bg-white p-1"
              >
                {selection.intervals.map((value) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={selection.selected === value}
                    disabled={isPending}
                    onClick={() => {
                      setTrialConsent(null);
                      setAccepted(false);
                      setInterval(value);
                    }}
                    className="min-h-10 rounded-full px-5 text-sm font-semibold text-slate-600 aria-pressed:bg-slate-900 aria-pressed:text-white"
                  >
                    {value === "MONTH" ? "Monthly" : "Yearly"}
                  </button>
                ))}
              </div>
            )}
            {canStart && checkoutAvailable && (
              <label className="grid min-w-52 gap-1 text-sm text-slate-700">
                Promotion or coupon code
                <input
                  className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-slate-900"
                  value={couponCode}
                  onChange={(event) =>
                    setCouponCode(event.target.value.toUpperCase())
                  }
                  maxLength={32}
                  autoComplete="off"
                  placeholder="Optional"
                />
              </label>
            )}
          </div>
          {cards.length === 0 ? (
            <p className="mt-5 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
              No purchasable plans are configured yet. Please contact support.
            </p>
          ) : (
            <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {displayPlans.map((plan) => (
                <article
                  key={plan.id}
                  className={
                    plan.current
                      ? "min-w-0 rounded-xl border-2 border-teal-700 bg-white p-5 shadow-sm"
                      : "min-w-0 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                  }
                >
                  {plan.current && (
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-teal-800">
                      Current plan
                    </p>
                  )}
                  <h3 className="text-xl font-semibold text-slate-900">
                    {plan.displayName}
                  </h3>
                  <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">
                    {formatPrice(plan.amountMinor, plan.currency)}
                    <span className="ml-1 text-sm font-normal tracking-normal text-slate-600">
                      / {plan.intervalCount > 1 && plan.intervalCount + " "}
                      {plan.interval.toLowerCase()}
                      {plan.intervalCount > 1 && "s"}
                    </span>
                  </p>
                  {plan.interval === "YEAR" && (
                    <p className="mt-1 text-xs text-slate-500">
                      Billed as a full annual payment, not monthly instalments.
                    </p>
                  )}
                  {plan.savings !== null && (
                    <p className="mt-2 text-sm font-medium text-teal-800">
                      Save {formatPrice(plan.savings, plan.currency)} per year
                      compared with monthly billing
                    </p>
                  )}
                  {plan.description && (
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                      {plan.description}
                    </p>
                  )}
                  {plan.trial && canManageBilling && canStart && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => {
                        setClock(Date.now());
                        setTrialConsent(
                          buildTrialConsent(
                            plan,
                            trialAuthorizationDeadline(new Date()),
                          ),
                        );
                        setAccepted(false);
                      }}
                      className="mt-4 min-h-11 w-full rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-60"
                    >
                      {termsExpired && trialConsent?.planVersionId === plan.id
                        ? "Review fresh trial terms"
                        : "Review 7-day free trial"}
                    </button>
                  )}
                  {plan.trial &&
                    canManageBilling &&
                    canStart &&
                    trialConsent?.planVersionId === plan.id && (
                      <div className="mt-4 space-y-3 rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm">
                        <p className="font-semibold">Payment terms</p>
                        {termsExpired ? (
                          <p role="alert">
                            These terms expired. Review fresh trial terms above
                            and confirm the new charge date.
                          </p>
                        ) : (
                          <p
                            role="timer"
                            className="font-semibold tabular-nums"
                          >
                            {timeLeft(trialConsent.checkoutExpiresAt, now)} left
                            to finish authorization
                          </p>
                        )}
                        <p>
                          Authorize by{" "}
                          {formatDateTime(trialConsent.checkoutExpiresAt)} IST.
                        </p>
                        <p>
                          First subscription charge:{" "}
                          {formatPrice(plan.amountMinor, plan.currency)} on{" "}
                          {formatDateTime(trialConsent.firstChargeAt)} IST.
                        </p>
                        <p>Recurs every {plan.interval.toLowerCase()}.</p>
                        <p>
                          Cancel in Billing before the first subscription
                          charge. Cancellation must be confirmed by the
                          provider.
                        </p>
                        <p>Razorpay may require an authorization payment.</p>
                        <p>Abandoned reservations consume trial eligibility.</p>
                        <p>
                          Review the exact authorization deadline and charge
                          date. No workspace access is granted until
                          confirmation.
                        </p>
                        <label className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            checked={accepted && !termsExpired}
                            disabled={isPending || termsExpired}
                            onChange={(e) => setAccepted(e.target.checked)}
                          />
                          <span>I agree to the recurring payment terms.</span>
                        </label>
                        <button
                          type="button"
                          disabled={isPending || !accepted || termsExpired}
                          onClick={() => void beginTrial(trialConsent)}
                          className="min-h-11 w-full rounded-lg bg-teal-800 px-3 font-semibold text-white disabled:opacity-60"
                        >
                          {isPending
                            ? "Preparing checkout…"
                            : "Authorize AutoPay"}
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => {
                            setTrialConsent(null);
                            setAccepted(false);
                          }}
                          className="min-h-10 w-full rounded-lg border border-teal-700 px-3 font-medium text-teal-900 disabled:opacity-60"
                        >
                          Back to plans
                        </button>
                      </div>
                    )}
                  {plan.purchasable &&
                    !trialConsent &&
                    canManageBilling &&
                    (canStart ||
                      (canChange &&
                        plan.code !== subscription?.planVersion.code)) && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          void (canStart
                            ? beginCheckout(plan.id)
                            : schedulePlanChange(plan.id))
                        }
                        className="mt-4 min-h-11 w-full rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                      >
                        {isPending
                          ? "Please wait…"
                          : canStart
                            ? plan.trial
                              ? "Pay now (skip free trial)"
                              : "Continue to checkout"
                            : "Schedule plan change"}
                      </button>
                    )}
                  <PlanEntitlementSummary entitlements={plan.entitlements} />
                </article>
              ))}
            </div>
          )}
          {displayPlans.length > 1 && <PlanComparison plans={displayPlans} />}
        </section>
      )}
      {!subscription && canManageBilling && checkoutAvailable && (
        <p className="text-sm text-slate-600">
          Your workspace is ready. Choose an available plan to activate access.
        </p>
      )}
      <p className="text-xs leading-5 text-slate-500">
        DentalFlow stores subscription and payment references only. Card details
        are collected and handled by Razorpay, never stored here.
      </p>
    </div>
  );
}
