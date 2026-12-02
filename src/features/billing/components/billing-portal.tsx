"use client";

import { useState } from "react";

import {
  cancelBillingSubscriptionAction,
  startBillingCheckoutAction,
  scheduleBillingPlanChangeAction,
} from "@/features/billing/actions";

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
  checkoutExpired: boolean;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
  graceUntil: Date | null;
  cancelAtPeriodEnd: boolean;
  pendingPlanChangeAt: Date | null;
  pendingPlanVersion: Readonly<{ displayName: string }> | null;
  planVersion: Readonly<{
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
    providerPaymentId: string;
    amountMinor: number;
    currency: string;
    status: string;
    failureCode: string | null;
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
  clinicId: string;
  canManageBilling: boolean;
  plans: readonly BillingPlan[];
  subscription: BillingPortalData | null;
  usage: BillingUsage;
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
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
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
        <ul className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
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
                / {row.limit ? row.limit.toLocaleString("en-IN") : "No limit"}
              </span>
            </dd>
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
    maximumFractionDigits: 0,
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

function humanizeStatus(status: string): string {
  return status.toLowerCase().replaceAll("_", " ");
}

export function BillingPortal({
  clinicId,
  canManageBilling,
  plans,
  subscription,
  usage,
}: BillingPortalProps) {
  const [isPending, setIsPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [confirmCancellation, setConfirmCancellation] = useState(false);

  async function beginCheckout(planVersionId: string) {
    setIsPending(true);
    setNotice(null);
    setError(null);
    setCheckoutUrl(null);
    try {
      const result = await startBillingCheckoutAction(clinicId, planVersionId);
      setCheckoutUrl(result.checkoutUrl ?? null);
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
    } catch {
      setError("We couldn't connect to billing. Please try again.");
    } finally {
      setIsPending(false);
    }
  }

  const canRequestCancellation = Boolean(
    canManageBilling &&
    subscription?.checkoutUrl &&
    !subscription.cancelAtPeriodEnd &&
    !["CANCELLED", "EXPIRED", "FAILED"].includes(subscription.status),
  );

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

      {!canManageBilling && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Your clinic subscription is managed by the clinic owner. Ask the owner
          to complete or update payment to restore workspace access.
        </p>
      )}

      <UsageSummary usage={usage} subscription={subscription} />

      {subscription ? (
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

          <dl className="mt-5 grid gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2">
            {subscription.trialEndsAt && (
              <div>
                <dt className="text-slate-500">Trial ends</dt>
                <dd className="mt-1 font-medium text-slate-800">
                  {formatDate(subscription.trialEndsAt)}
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
            subscription.checkoutUrl &&
            !subscription.checkoutExpired &&
            [
              "CHECKOUT_PENDING",
              "TRIALING",
              "PAST_DUE",
              "GRACE_PERIOD",
            ].includes(subscription.status) && (
              <a
                className="mt-5 inline-flex min-h-10 items-center justify-center rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
                href={subscription.checkoutUrl}
                rel="noreferrer"
                target="_blank"
              >
                Continue provider checkout
              </a>
            )}
          {subscription.checkoutExpired &&
            ["CHECKOUT_PENDING", "PAST_DUE", "GRACE_PERIOD"].includes(
              subscription.status,
            ) && (
              <p className="mt-4 text-sm text-amber-800">
                {subscription.status === "CHECKOUT_PENDING"
                  ? "The provider checkout link has expired. Start a fresh checkout below."
                  : "The provider checkout link has expired. Contact support to request payment-method help."}
              </p>
            )}

          {canRequestCancellation && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              {confirmCancellation ? (
                <div className="space-y-3">
                  <p className="text-sm text-slate-700">
                    Cancellation will take effect at the end of the current
                    billing period. Existing clinical records remain available.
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
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <h2 className="text-xl font-semibold text-slate-900">
            Choose a subscription
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Subscription access is confirmed only by a verified provider
            notification. A return from checkout does not mark a payment as
            successful.
          </p>
          {plans.length === 0 ? (
            <p className="mt-5 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
              No purchasable plans are configured yet. Please contact support.
            </p>
          ) : (
            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              {plans.map((plan) => (
                <article
                  className="rounded-lg border border-slate-200 p-5"
                  key={plan.id}
                >
                  <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
                    {plan.code} · version {plan.version}
                  </p>
                  <h3 className="mt-1 text-lg font-semibold text-slate-900">
                    {plan.displayName}
                  </h3>
                  {plan.description && (
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                      {plan.description}
                    </p>
                  )}
                  <p className="mt-4 text-lg font-semibold text-slate-900">
                    {formatPrice(plan.amountMinor, plan.currency)}
                    <span className="ml-1 text-sm font-normal text-slate-500">
                      / {plan.intervalCount} {plan.interval.toLowerCase()}
                      {plan.intervalCount > 1 ? "s" : ""}
                    </span>
                  </p>
                  <PlanEntitlementSummary entitlements={plan.entitlements} />
                  {canManageBilling ? (
                    <button
                      className="mt-5 inline-flex min-h-10 w-full items-center justify-center rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={isPending}
                      onClick={() => void beginCheckout(plan.id)}
                      type="button"
                    >
                      {isPending
                        ? "Preparing checkout…"
                        : "Pay and start subscription"}
                    </button>
                  ) : (
                    <p className="mt-5 text-sm text-slate-500">
                      Only the clinic owner can activate a subscription.
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
      {subscription &&
        (["CANCELLED", "EXPIRED", "FAILED"].includes(subscription.status) ||
          (subscription.status === "CHECKOUT_PENDING" &&
            subscription.checkoutExpired) ||
          (["PAST_DUE", "GRACE_PERIOD"].includes(subscription.status) &&
            subscription.graceUntil !== null &&
            subscription.graceUntil.getTime() <= Date.now())) && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <h2 className="text-xl font-semibold text-slate-900">
              Start a new subscription
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {["PAST_DUE", "GRACE_PERIOD"].includes(subscription.status)
                ? "The payment grace period has ended. Start a new subscription to restore paid access. Existing clinical records remain available."
                : "The previous provider subscription cannot be restarted. A new checkout requires immediate payment."}
            </p>
            {plans.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                No purchasable plans are configured yet.
              </p>
            ) : (
              <div className="mt-4 flex flex-wrap gap-3">
                {plans.map((plan) => (
                  <div
                    className="w-full rounded-lg border border-slate-200 p-4 sm:w-[calc(50%-0.5rem)]"
                    key={plan.id}
                  >
                    <p className="font-semibold text-slate-900">
                      {plan.displayName}
                    </p>
                    <p className="mt-1 text-sm text-slate-600">
                      {formatPrice(plan.amountMinor, plan.currency)} /{" "}
                      {plan.intervalCount} {plan.interval.toLowerCase()}
                      {plan.intervalCount > 1 ? "s" : ""}
                    </p>
                    <PlanEntitlementSummary entitlements={plan.entitlements} />
                    {canManageBilling && (
                      <button
                        className="mt-4 inline-flex min-h-10 w-full items-center justify-center rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
                        disabled={isPending}
                        onClick={() => void beginCheckout(plan.id)}
                        type="button"
                      >
                        {isPending
                          ? "Preparing checkout…"
                          : `Choose ${plan.displayName}`}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      {subscription && plans.length > 0 && (
        <section
          aria-labelledby="available-plans-heading"
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
        >
          <h2
            id="available-plans-heading"
            className="text-xl font-semibold text-slate-900"
          >
            Compare available plans
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Compare the limits and modules configured for sale. Eligible plan
            changes are scheduled for the end of the current billing period.
          </p>
          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            {plans.map((plan) => (
              <article
                className="rounded-lg border border-slate-200 p-5"
                key={plan.id}
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
                  {plan.code} · version {plan.version}
                </p>
                <h3 className="mt-1 text-lg font-semibold text-slate-900">
                  {plan.displayName}
                </h3>
                {plan.description && (
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {plan.description}
                  </p>
                )}
                <p className="mt-4 text-lg font-semibold text-slate-900">
                  {formatPrice(plan.amountMinor, plan.currency)}
                  <span className="ml-1 text-sm font-normal text-slate-500">
                    / {plan.intervalCount} {plan.interval.toLowerCase()}
                    {plan.intervalCount > 1 ? "s" : ""}
                  </span>
                </p>
                <PlanEntitlementSummary entitlements={plan.entitlements} />
                {canManageBilling &&
                  subscription.status === "ACTIVE" &&
                  !subscription.cancelAtPeriodEnd &&
                  !subscription.pendingPlanVersion &&
                  plan.code !== subscription.planVersion.code && (
                    <button
                      className="mt-4 inline-flex min-h-10 w-full items-center justify-center rounded-md border border-teal-700 px-4 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-60"
                      disabled={isPending}
                      onClick={() => void schedulePlanChange(plan.id)}
                      type="button"
                    >
                      {isPending ? "Scheduling…" : "Schedule plan change"}
                    </button>
                  )}
              </article>
            ))}
          </div>
        </section>
      )}
      {checkoutUrl && (
        <a
          className="inline-flex min-h-10 items-center justify-center rounded-md border border-teal-700 px-4 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
          href={checkoutUrl}
          rel="noreferrer"
          target="_blank"
        >
          Continue to provider checkout
        </a>
      )}
      <p className="text-xs leading-5 text-slate-500">
        DentalFlow stores subscription and payment references only. Card details
        are collected and handled by Razorpay, never stored here.
      </p>
    </div>
  );
}
