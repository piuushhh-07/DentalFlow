import Link from "next/link";
import { ClinicRole } from "@prisma/client";
import { notFound } from "next/navigation";
import { z } from "zod";

import { AppShell } from "@/components/layout/app-shell";
import { ScheduleResourceForm } from "@/features/appointments/components/schedule-resource-form";
import { listScheduleResources } from "@/features/appointments/lib/appointment-repository";
import {
  ClinicAccessDeniedError,
  ClinicRoleDeniedError,
} from "@/features/auth/lib/authorization";
import { requireClinicRole } from "@/features/auth/lib/server-auth";
import { SetupStepGuidance } from "@/features/onboarding/components/setup-step-guidance";
import { setupStepNavigation } from "@/features/onboarding/lib/setup-guidance";
import { SetupProgress } from "@/features/onboarding/components/setup-progress";
import { readSetupActivity } from "@/features/onboarding/lib/setup-activity";
import { setupWizard } from "@/features/onboarding/lib/setup-wizard";
import { SetupHelp } from "@/components/onboarding/setup-help";

export const dynamic = "force-dynamic";

export default async function ClinicSetupPage({
  params,
  searchParams,
}: {
  params: Promise<{ clinicId: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  const [route, query] = await Promise.all([params, searchParams]);
  const parsed = z.string().uuid().safeParse(route.clinicId);
  if (!parsed.success) notFound();

  let owner;
  try {
    owner = await requireClinicRole(parsed.data, [ClinicRole.OWNER]);
  } catch (error) {
    if (
      error instanceof ClinicAccessDeniedError ||
      error instanceof ClinicRoleDeniedError
    ) {
      notFound();
    }
    throw error;
  }

  const clinicId = owner.clinicId;
  const [resources, activity] = await Promise.all([
    listScheduleResources(clinicId),
    readSetupActivity(clinicId),
  ]);
  const wizard = setupWizard(
    {
      hasDentist: resources.dentists.some((item) => item.active),
      hasChair: resources.chairs.some((item) => item.active),
      ...activity,
    },
    query.step,
  );
  const base = `/clinic/${clinicId}`;
  const links = {
    resources: `${base}/appointments#schedule-resources`,
    hours: `${base}/settings/hours`,
    patient: `${base}/patients/new`,
    appointment: `${base}/appointments`,
    team: `${base}/settings/staff`,
  };
  const labels = {
    resources: "Manage schedule resources",
    hours: "Set working hours",
    patient: "Add a patient",
    appointment: "Open calendar",
    team: "Manage staff access",
  };
  const navigation = setupStepNavigation(
    clinicId,
    wizard.steps,
    wizard.current.id,
  );
  const recommendation = wizard.recommendation;

  return (
    <AppShell clinicId={clinicId}>
      <div className="mx-auto max-w-4xl space-y-6">
        <Link
          href={base}
          className="text-sm font-medium text-teal-800 hover:underline"
        >
          Back to dashboard
        </Link>
        <header className="space-y-2">
          <p className="text-sm font-semibold text-teal-800">Getting started</p>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
            Set up your clinic
          </h1>
          <p className="text-sm text-slate-600">
            Start with your dentist and treatment chair. Patients, visits and
            staff are optional. You can leave and return at any time.
          </p>
        </header>
        <div className="space-y-4">
          <SetupProgress progress={wizard} />
          {recommendation && recommendation.id !== wizard.current.id && (
            <aside className="flex flex-col gap-3 rounded-xl border border-teal-200 bg-teal-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase text-teal-800">
                  {recommendation.optional
                    ? "Suggested optional step"
                    : "Recommended next step"}
                </p>
                <h2 className="mt-1 font-semibold text-slate-900">
                  {recommendation.title}
                </h2>
              </div>
              <Link
                href={`${base}/setup?step=${recommendation.id}`}
                className="inline-flex min-h-11 items-center self-start rounded-lg border border-teal-700 bg-white px-4 text-sm font-semibold text-teal-800"
              >
                View step
              </Link>
            </aside>
          )}
          <nav aria-label="Clinic setup steps">
            <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {wizard.steps.map((step) => (
                <li key={step.id}>
                  <Link
                    href={`${base}/setup?step=${step.id}`}
                    aria-current={
                      step.id === wizard.current.id ? "step" : undefined
                    }
                    className="block h-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-medium text-slate-900 focus-visible:ring-2 focus-visible:ring-teal-700 aria-[current=step]:border-teal-700 aria-[current=step]:bg-teal-50"
                  >
                    {step.title}
                    <span className="mt-1 block text-xs text-slate-600">
                      {step.optional ? "Optional" : "Essential"}
                      {step.done && " · Complete"}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </nav>
        </div>
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <h2 className="text-xl font-semibold text-slate-900">
            {wizard.current.title}
          </h2>
          <p className="text-sm leading-6 text-slate-600">
            {wizard.current.description}
          </p>
          <SetupStepGuidance step={wizard.current.id} />
          {wizard.current.id === "resources" && (
            <ScheduleResourceForm
              clinicId={clinicId}
              dentists={resources.dentists}
              chairs={resources.chairs}
            />
          )}
          {wizard.current.optional && (
            <p className="text-sm font-medium text-teal-800">
              This step is optional and does not affect setup progress.
            </p>
          )}
          {wizard.current.id === "team" && (
            <p className="text-sm text-slate-600">
              Invitations require a configured email provider. Only invite
              people authorized to access your clinic.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Link
              href={links[wizard.current.id]}
              className="inline-flex min-h-11 items-center rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800"
            >
              {labels[wizard.current.id]}
            </Link>
            {navigation.previous && (
              <Link
                href={navigation.previous}
                className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700"
              >
                Previous step
              </Link>
            )}
            {navigation.next && (
              <Link
                href={navigation.next.href}
                className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700"
              >
                {navigation.next.label}
              </Link>
            )}
            <Link
              href={base}
              className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700"
            >
              {wizard.completed === wizard.total
                ? "Open dashboard"
                : "Continue later"}
            </Link>
          </div>
        </section>
        <SetupHelp clinicId={clinicId} />
      </div>
    </AppShell>
  );
}
