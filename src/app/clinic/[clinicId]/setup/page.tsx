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
import { setupWizard } from "@/features/onboarding/lib/setup-wizard";
import { prisma } from "@/lib/db/prisma";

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
  const [resources, patients, appointments, staff] = await Promise.all([
    listScheduleResources(clinicId),
    prisma.patient.count({ where: { clinicId } }),
    prisma.appointment.count({ where: { clinicId } }),
    prisma.clinicMembership.count({
      where: { clinicId, active: true, revokedAt: null, role: "STAFF" },
    }),
  ]);
  const counts = {
    dentists: resources.dentists.filter((item) => item.active).length,
    chairs: resources.chairs.filter((item) => item.active).length,
    patients,
    appointments,
    staff,
  };
  const wizard = setupWizard(counts, query.step);
  const base = `/clinic/${clinicId}`;
  const links = {
    resources: `${base}/appointments#schedule-resources`,
    patient: `${base}/patients/new`,
    appointment: `${base}/appointments`,
    team: `${base}/settings/staff`,
  };
  const labels = {
    resources: "Manage schedule resources",
    patient: "Add a patient",
    appointment: "Open calendar",
    team: "Manage staff access",
  };
  const index = wizard.steps.findIndex((step) => step.id === wizard.current.id);
  const next = wizard.steps[index + 1];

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
            Your progress reflects the records saved in this clinic. You can
            return to setup at any time.
          </p>
        </header>
        <div className="space-y-3">
          <p className="text-sm font-medium text-slate-700">
            {wizard.completed} of {wizard.total} essentials complete
          </p>
          <progress
            aria-label="Clinic setup essentials"
            className="h-2 w-full accent-teal-700"
            max={wizard.total}
            value={wizard.completed}
          />
          {wizard.nextRequired && (
            <p className="text-sm text-teal-800">
              Recommended next step: {wizard.nextRequired.title}
            </p>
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
                    className="block h-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-medium text-slate-900 aria-[current=step]:border-teal-700"
                  >
                    {step.title}
                    <span className="mt-1 block text-xs text-slate-600">
                      {step.done
                        ? "Complete"
                        : step.optional
                          ? "Optional"
                          : "Not complete"}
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
          {wizard.current.id === "resources" && (
            <ScheduleResourceForm
              clinicId={clinicId}
              dentists={resources.dentists}
              chairs={resources.chairs}
            />
          )}
          {wizard.current.id === "team" && (
            <p className="text-sm text-slate-600">
              This step is optional. Invitations require a configured email
              provider. Only invite people authorized to access your clinic.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Link
              href={links[wizard.current.id]}
              className="inline-flex min-h-10 items-center rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800"
            >
              {labels[wizard.current.id]}
            </Link>
            {next && (
              <Link
                href={`${base}/setup?step=${next.id}`}
                className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700"
              >
                {wizard.current.done ? "Next step" : "Skip for now"}
              </Link>
            )}
            <Link
              href={base}
              className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700"
            >
              {wizard.completed === wizard.total
                ? "Open dashboard"
                : "Continue later"}
            </Link>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
