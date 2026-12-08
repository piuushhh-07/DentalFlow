import "server-only";

import Link from "next/link";
import {
  ArrowRight,
  CalendarPlus,
  CheckCircle2,
  Globe2,
  UserPlus,
  Users,
} from "lucide-react";

import {
  dashboardSetupAction,
  setupWizard,
} from "@/features/onboarding/lib/setup-wizard";
import { prisma } from "@/lib/db/prisma";

type ClinicSetupChecklistProps = Readonly<{
  clinicId: string;
  clinicName: string;
}>;

export async function ClinicSetupChecklist({
  clinicId,
  clinicName,
}: ClinicSetupChecklistProps) {
  const [dentists, chairs, patients, appointments, staff, bookingSettings] =
    await Promise.all([
      prisma.clinicDentist.count({ where: { clinicId, active: true } }),
      prisma.treatmentChair.count({ where: { clinicId, active: true } }),
      prisma.patient.count({ where: { clinicId } }),
      prisma.appointment.count({ where: { clinicId } }),
      prisma.clinicMembership.count({
        where: { clinicId, role: "STAFF", active: true, revokedAt: null },
      }),
      prisma.clinic.findUnique({
        where: { id: clinicId },
        select: { publicBookingEnabled: true },
      }),
    ]);

  const counts = { dentists, chairs, patients, appointments, staff };
  const progress = setupWizard(counts);
  const action = dashboardSetupAction(counts);
  const requiredItems = progress.steps.filter((item) => !item.optional);
  const icons = {
    resources: Users,
    patient: UserPlus,
    appointment: CalendarPlus,
    team: Users,
  };
  const completed = progress.completed;
  const allRequiredComplete = progress.nextRequired === null;
  const onlineBookingEnabled = bookingSettings?.publicBookingEnabled ?? false;

  return (
    <>
      {action && (
        <section
          aria-labelledby="welcome-heading"
          className="mt-6 rounded-2xl bg-slate-900 p-6 text-white sm:p-8"
        >
          <p className="text-sm font-medium text-teal-200">Your workspace</p>
          <h2
            id="welcome-heading"
            className="mt-2 break-words text-2xl font-semibold tracking-tight"
          >
            Welcome, {clinicName}
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">
            Start with the essentials. Your progress updates as you save real
            clinic records, and you can finish setup at your own pace.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-teal-300 px-4 text-sm font-semibold text-slate-950 hover:bg-teal-200"
              href={`/clinic/${clinicId}/setup?step=${action.step}`}
            >
              {action.label}
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
            <Link
              className="inline-flex min-h-11 items-center rounded-lg border border-slate-600 px-4 text-sm font-medium text-white hover:bg-slate-800"
              href={`/clinic/${clinicId}/billing`}
            >
              View subscription
            </Link>
          </div>
        </section>
      )}
      <section
        aria-labelledby="clinic-setup-heading"
        className="mt-6 rounded-2xl border border-teal-200 bg-gradient-to-br from-white to-teal-50/60 p-5 shadow-sm sm:p-6"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-teal-700">
              Getting started
            </p>
            <h2
              id="clinic-setup-heading"
              className="mt-1 text-lg font-semibold text-slate-900"
            >
              Your clinic setup
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Complete these essentials to get your clinic running.
            </p>
          </div>
          <div className="shrink-0 rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-teal-800 ring-1 ring-teal-100">
            {completed} of {requiredItems.length} complete
          </div>
        </div>

        <div
          aria-label={`${completed} of ${requiredItems.length} setup steps complete`}
          className="mt-4 h-2 overflow-hidden rounded-full bg-teal-100"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={requiredItems.length}
          aria-valuenow={completed}
        >
          <div
            className="h-full rounded-full bg-teal-700 transition-[width]"
            style={{ width: `${(completed / requiredItems.length) * 100}%` }}
          />
        </div>

        {progress.nextRequired && (
          <p className="mt-4 rounded-lg bg-teal-100/60 px-3 py-2 text-sm text-teal-900">
            Next: {progress.nextRequired.title}. Completed steps are saved
            automatically.
          </p>
        )}

        <ul className="mt-4 grid gap-2 md:grid-cols-3">
          {requiredItems.map((item) => {
            const Icon = icons[item.id];
            return (
              <li key={item.id}>
                <Link
                  className="group flex h-full gap-3 rounded-xl border border-slate-200 bg-white p-3 transition hover:border-teal-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                  href={`/clinic/${clinicId}/setup?step=${item.id}`}
                >
                  <span className="mt-0.5 shrink-0 text-teal-700">
                    {item.done ? (
                      <CheckCircle2
                        aria-label="Completed"
                        className="size-5"
                      />
                    ) : (
                      <Icon aria-hidden="true" className="size-5" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 text-sm font-semibold text-slate-900">
                      {item.title}
                      <ArrowRight
                        aria-hidden="true"
                        className="size-3.5 shrink-0 opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100"
                      />
                    </span>
                    <span className="mt-1 block text-xs leading-5 text-slate-500">
                      {item.done ? "Completed" : item.description}
                      {item.id === progress.nextRequired?.id && (
                        <span className="mt-1 block font-semibold text-teal-800">
                          Recommended next step
                        </span>
                      )}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 text-teal-700">
                {onlineBookingEnabled ? (
                  <CheckCircle2 aria-label="Enabled" className="size-5" />
                ) : (
                  <Globe2 aria-hidden="true" className="size-5" />
                )}
              </span>
              <span>
                <span className="block text-sm font-semibold text-slate-900">
                  Online appointment requests
                  <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                    Optional
                  </span>
                </span>
                <span className="mt-1 block text-xs leading-5 text-slate-500">
                  {onlineBookingEnabled
                    ? "Enabled — patients can request appointments through your public booking page."
                    : "Let patients request appointments online. You can review each request before confirming it."}
                </span>
              </span>
            </div>
            <Link
              className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
              href={`/clinic/${clinicId}/appointments`}
            >
              {onlineBookingEnabled ? "Manage booking" : "Set up booking"}
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2 border-t border-teal-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-sm text-slate-600">
            <Users
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-teal-700"
            />
            <span>
              <strong className="font-semibold text-slate-800">
                Team access:
              </strong>{" "}
              {staff > 0
                ? `${staff} active staff member${staff === 1 ? "" : "s"} added`
                : "Optional — invite reception or clinical staff when you are ready."}
            </span>
          </div>
          <Link
            className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
            href={`/clinic/${clinicId}/settings/team`}
          >
            Manage team
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>

        <Link
          className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800"
          href={`/clinic/${clinicId}/setup`}
        >
          {allRequiredComplete
            ? "Review clinic setup"
            : "Continue guided setup"}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>

        {allRequiredComplete && (
          <p className="mt-3 text-sm font-medium text-teal-800">
            Essential setup is complete. Revisit these steps anytime.
          </p>
        )}
      </section>
    </>
  );
}
