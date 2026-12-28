import { canReadPatientArchive } from "@/features/billing/lib/record-portability";
import { isClinicSuspended } from "@/features/clinic-access/lib/access-state";
import Link from "next/link";
import { ArrowLeft, HeartHandshake } from "lucide-react";
import { notFound } from "next/navigation";
import { z } from "zod";

import { canUsePaidEntitlements } from "@/features/billing/lib/billing-validation";
import { readClinicSubscriptionAccess } from "@/features/billing/lib/subscription-access";
import { prisma } from "@/lib/db/prisma";
import { AppShell } from "@/components/layout/app-shell";
import { signOut } from "@/features/auth/sign-out-action";
import { BillingReminder } from "@/features/billing/components/billing-reminder";
import { billingReminder } from "@/features/billing/lib/billing-reminder";
import { ClinicAccessDeniedError } from "@/features/auth/lib/authorization";
import { requireClinicMembership } from "@/features/auth/lib/server-auth";
import { BillingPortal } from "@/features/billing/components/billing-portal";
import { billingPaymentSummary } from "@/features/billing/lib/billing-payment-summary";
import {
  canOfferClinicTrial,
  getClinicBillingPortalData,
  getClinicBillingUsage,
  listAvailableBillingPlans,
  isAutoPayTrialEnabled,
  isCheckoutAvailable,
} from "@/features/billing/lib/billing-repository";
import { measureServerOperation } from "@/lib/performance/server-timing";

type BillingPageProps = Readonly<{
  params: Promise<{ clinicId: string }>;
}>;

export const dynamic = "force-dynamic";

export default async function ClinicBillingPage({ params }: BillingPageProps) {
  const resolvedParams = await params;
  const clinicId = z.string().uuid().safeParse(resolvedParams.clinicId);
  if (!clinicId.success) notFound();

  let membership;
  try {
    membership = await requireClinicMembership(clinicId.data, {
      allowUnpaid: true,
      allowSuspended: true,
    });
  } catch (error) {
    if (error instanceof ClinicAccessDeniedError) {
      notFound();
    }
    throw error;
  }

  // This is also the unpaid redirect target for staff. Never serialize the
  // owner portal (including provider links and payments) into a staff response.
  if (membership.role !== "OWNER") {
    const eligible = canUsePaidEntitlements(
      await readClinicSubscriptionAccess(prisma, membership.clinicId),
    );
    return (
      <main className="min-h-svh bg-slate-50 px-5 py-16 text-slate-900">
        <section className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
          <p className="text-sm font-semibold text-teal-800">
            DentalFlow · Staff access
          </p>
          <h1 className="mt-3 text-2xl font-semibold">Clinic subscription</h1>
          <p className="mt-4 text-sm leading-6 text-slate-700">
            Your clinic owner manages this subscription.{" "}
            {eligible
              ? "Your workspace is available."
              : "Ask the owner to restore workspace access. You can also switch to another clinic."}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-4 text-sm font-semibold text-teal-800">
            <Link
              className="rounded-lg bg-teal-700 px-4 py-3 text-white"
              href={`/clinic/${membership.clinicId}`}
            >
              {eligible ? "Open workspace" : "Check access again"}
            </Link>
            <Link className="underline" href="/clinics">
              Switch clinic
            </Link>
            <form action={signOut}>
              <button className="py-3 underline" type="submit">
                Sign out
              </button>
            </form>
          </div>
        </section>
      </main>
    );
  }

  const [subscription, plans, usage, checkoutAvailable] = await Promise.all([
    measureServerOperation("billing.subscription_portal", () =>
      getClinicBillingPortalData(membership),
    ),
    measureServerOperation("billing.available_plans", () =>
      listAvailableBillingPlans(),
    ),
    measureServerOperation("billing.usage", () =>
      getClinicBillingUsage(membership.clinicId),
    ),
    isCheckoutAvailable(),
  ]);
  const autoPayEnabled = checkoutAvailable && isAutoPayTrialEnabled();
  const offerTrial =
    autoPayEnabled &&
    membership.role === "OWNER" &&
    !subscription &&
    (await canOfferClinicTrial(membership.userId, membership.clinicId));
  const asOf = new Date();
  const serverNow = asOf.getTime();
  const checkoutExpired = Boolean(
    subscription?.checkoutExpiresAt &&
    +subscription.checkoutExpiresAt <= serverNow,
  );
  const portalSubscription = subscription
    ? {
        ...subscription,
        status:
          subscription.status === "TRIALING" &&
          subscription.providerSubscriptionId === null &&
          subscription.trialEndsAt &&
          subscription.trialEndsAt <= asOf
            ? "EXPIRED"
            : subscription.status,
        checkoutUrl: checkoutExpired ? null : subscription.checkoutUrl,
        providerLinked: Boolean(subscription.providerSubscriptionId),
        checkoutUnsent:
          subscription.providerCheckoutAttemptedAt === null &&
          subscription.providerSubscriptionId === null &&
          subscription.checkoutUrl === null,
      }
    : null;

  const archiveAvailable =
    subscription &&
    !canUsePaidEntitlements(
      await readClinicSubscriptionAccess(prisma, membership.clinicId),
      asOf,
    ) &&
    !(await isClinicSuspended(prisma, membership.clinicId)) &&
    (await canReadPatientArchive(prisma, membership, asOf));

  const reminder =
    membership.role === "OWNER" && subscription
      ? billingReminder(subscription, asOf)
      : null;

  const portal = (
    <BillingPortal
      serverNow={serverNow}
      clinicId={membership.clinicId}
      canManageBilling={membership.role === "OWNER"}
      usage={usage}
      plans={plans}
      checkoutAvailable={checkoutAvailable}
      offerTrial={offerTrial}
      autoPayEnabled={autoPayEnabled}
      subscription={portalSubscription}
      paymentSummary={
        portalSubscription
          ? billingPaymentSummary(portalSubscription, asOf)
          : null
      }
    />
  );

  if (membership.role === "OWNER" && !subscription) {
    return (
      <div className="min-h-svh bg-slate-50">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-teal-700 text-white">
                <HeartHandshake aria-hidden="true" className="size-5" />
              </span>
              <span className="text-lg font-bold text-slate-900">
                DentalFlow
              </span>
            </div>
            <form action={signOut}>
              <button
                type="submit"
                className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Sign out
              </button>
            </form>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <div className="mb-8 space-y-3 text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-800">
              Clinic setup · Subscription
            </p>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              Find the right plan for your clinic
            </h1>
            <p className="mx-auto max-w-xl text-sm leading-6 text-slate-600">
              Compare pricing and capacity. Review the payment terms before
              authorizing a subscription.
            </p>
            <Link
              href="/clinics"
              className="inline-block text-sm font-medium text-teal-800 underline"
            >
              Switch clinic
            </Link>
            <Link
              href={`/clinic/${membership.clinicId}/support`}
              className="ml-4 inline-block text-sm font-medium text-teal-800 underline"
            >
              Help centre
            </Link>
          </div>
          {portal}
        </main>
      </div>
    );
  }

  return (
    <AppShell
      clinicId={membership.clinicId}
      activeSection="billing"
      allowUnpaid
    >
      <div className="mx-auto max-w-6xl">
        <Link
          className="inline-flex min-h-9 items-center gap-2 rounded-md text-sm font-medium text-slate-600 hover:text-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          href={`/clinic/${membership.clinicId}`}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to clinic
        </Link>
        <div className="mb-6 mt-5">
          <p className="text-sm font-semibold text-teal-800">Clinic owner</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">
            Billing
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Manage the clinic&apos;s DentalFlow subscription and review billing
            records. This is separate from patient invoices and treatment
            payments.
          </p>
        </div>
        {archiveAvailable && (
          <p className="mb-4 text-sm">
            <Link
              className="font-semibold text-teal-800 underline"
              href={`/clinic/${membership.clinicId}/billing/records`}
            >
              Read and export existing patient records
            </Link>
          </p>
        )}
        {membership.role === "OWNER" && (
          <Link
            href={`/clinic/${membership.clinicId}/billing/history`}
            className="mb-5 inline-flex min-h-10 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-teal-800 hover:bg-slate-50"
          >
            View subscription payment history
          </Link>
        )}
        {membership.role === "OWNER" && (
          <Link
            href={`/clinic/${membership.clinicId}/billing/notifications`}
            className="mb-5 ml-2 inline-flex min-h-10 items-center rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-teal-800 hover:bg-slate-50"
          >
            View billing notifications
          </Link>
        )}
        <Link
          href={`/clinic/${membership.clinicId}/support`}
          className="mb-5 block text-sm font-medium text-teal-800 underline"
        >
          Help with your subscription
        </Link>
        {reminder && <BillingReminder reminder={reminder} />}
        {portal}
      </div>
    </AppShell>
  );
}
