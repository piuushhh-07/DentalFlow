import "server-only";

import Link from "next/link";
import {
  ArrowRight,
  CalendarPlus,
  CheckCircle2,
  Clock3,
  Globe2,
  UserPlus,
  Users,
} from "lucide-react";

import { SetupProgress } from "@/features/onboarding/components/setup-progress";
import { readSetupActivity } from "@/features/onboarding/lib/setup-activity";
import { setupWizard } from "@/features/onboarding/lib/setup-wizard";
import { readClinicFeatureFlagStates } from "@/features/feature-flags/lib/clinic-feature-flags";
import { prisma } from "@/lib/db/prisma";

type ClinicSetupChecklistProps = Readonly<{
  clinicId: string;
  clinicName: string;
  canBookOnline: boolean;
}>;

export async function ClinicSetupChecklist({
  clinicId,
  clinicName,
  canBookOnline,
}: ClinicSetupChecklistProps) {
  const [dentist, chair, activity, bookingSettings, featureFlags] =
    await Promise.all([
      prisma.clinicDentist.findFirst({
        where: { clinicId, active: true },
        select: { clinicId: true },
      }),
      prisma.treatmentChair.findFirst({
        where: { clinicId, active: true },
        select: { clinicId: true },
      }),
      readSetupActivity(clinicId),
      canBookOnline
        ? prisma.clinic.findUnique({
            where: { id: clinicId },
            select: { publicBookingEnabled: true },
          })
        : null,
      process.env.DENTALFLOW_CLINIC_FEATURE_FLAGS_ENABLED === "true"
        ? readClinicFeatureFlagStates(prisma, clinicId)
        : null,
    ]);

  const { staff } = activity;
  const progress = setupWizard({
    hasDentist: Boolean(dentist),
    hasChair: Boolean(chair),
    ...activity,
  });
  const icons = {
    resources: Users,
    hours: Clock3,
    patient: UserPlus,
    appointment: CalendarPlus,
    team: Users,
  };
  const allRequiredComplete = progress.nextAction === null;
  const onlineBookingEnabled = bookingSettings?.publicBookingEnabled ?? false;
  const contextualGuidanceEnabled =
    featureFlags?.CLINIC_SETUP_GUIDANCE.enabled === true;
  const contextualTip = {
    resources:
      "Add your active dentists and treatment chairs first so appointments can be scheduled accurately.",
    hours:
      "Clinic hours help patients and staff understand when appointments can be requested or booked.",
    patient:
      "Add patient details only when you are authorized to record them and the patient has visited.",
    appointment:
      "Confirm the patient, dentist, chair and time before saving an appointment.",
    team: "Invite only the staff members who need access, and assign each person the least access they need.",
  }[progress.recommendation?.id ?? "resources"];

  return (
    <>
      {progress.nextAction && (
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
            Set up your calendar at your own pace. You can return to this guide
            from the dashboard.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-teal-300 px-4 text-sm font-semibold text-slate-950 hover:bg-teal-200"
              href={`/clinic/${clinicId}/setup?step=resources`}
            >
              {progress.nextAction}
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
            You can finish without adding patients or booking appointments.
          </p>
        </div>
        <div className="mt-4">
          <SetupProgress progress={progress} />
        </div>

        {contextualGuidanceEnabled && progress.recommendation && (
          <aside className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-4">
            <h3 className="text-sm font-semibold text-sky-950">
              Helpful next step: {progress.recommendation.title}
            </h3>
            <p className="mt-1 text-sm leading-6 text-sky-900">
              {contextualTip}
            </p>
          </aside>
        )}

        <ul className="mt-4 grid gap-2 md:grid-cols-3">
          {progress.steps
            .filter((item) => item.id !== "team")
            .map((item) => {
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
                      <span className="flex flex-wrap items-center gap-1 text-sm font-semibold text-slate-900">
                        {item.title}
                        {item.optional && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                            Optional
                          </span>
                        )}
                        <ArrowRight
                          aria-hidden="true"
                          className="size-3.5 shrink-0 opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100"
                        />
                      </span>
                      <span className="mt-1 block text-xs leading-5 text-slate-500">
                        {item.done ? "Completed" : item.description}
                        {item.id === progress.recommendation?.id && (
                          <span className="mt-1 block font-semibold text-teal-800">
                            {item.optional
                              ? "When you’re ready"
                              : "Recommended next step"}
                          </span>
                        )}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
        </ul>

        {canBookOnline && (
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
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
                href={`/clinic/${clinicId}/appointments#online-booking`}
              >
                {onlineBookingEnabled ? "Manage booking" : "Set up booking"}
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-col gap-2 border-t border-teal-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-sm text-slate-600">
            <Users
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-teal-700"
            />
            <span>
              <strong className="font-semibold text-slate-800">
                Team access
              </strong>{" "}
              {staff > 0
                ? `· ${staff} active staff member${staff === 1 ? "" : "s"} added`
                : "is optional. Invite reception or clinical staff when you are ready."}
            </span>
          </div>
          <Link
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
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
      </section>
    </>
  );
}
