import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ClinicRole } from "@prisma/client";

import { AppShell } from "@/components/layout/app-shell";
import { ClinicAccessDeniedError } from "@/features/auth/lib/authorization";
import { requireClinicMembership } from "@/features/auth/lib/server-auth";
import { AppointmentCalendar } from "@/features/appointments/components/appointment-calendar";
import { ScheduleResourceForm } from "@/features/appointments/components/schedule-resource-form";
import { AppointmentRequestQueue } from "@/features/appointments/components/appointment-request-queue";
import { PatientCancellationRequestQueue } from "@/features/appointments/components/patient-cancellation-request-queue";
import { PublicBookingSettings } from "@/features/appointments/components/public-booking-settings";
import {
  getPublicBookingSettings,
  listAppointmentRequests,
  listPatientAppointmentCancellationRequests,
  listAppointmentResources,
  listClinicAppointmentsInRange,
  getAppointmentPrefill,
  listScheduleResources,
} from "@/features/appointments/lib/appointment-repository";
import {
  getAppointmentCalendarRange,
  type AppointmentCalendarView,
} from "@/features/appointments/lib/appointment-calendar";
import { getClinicToday } from "@/features/follow-ups/lib/follow-up-validation";
import { toClinicDateInput } from "@/features/treatments/lib/treatment-validation";
import { measureServerOperation } from "@/lib/performance/server-timing";

export const dynamic = "force-dynamic";

const daySchema = z.string().date();
const viewSchema = z.enum(["month", "week", "day"]);

export default async function ClinicAppointmentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ clinicId: string }>;
  searchParams: Promise<{
    date?: string;
    view?: string;
    patientId?: string;
    treatmentVisitId?: string;
  }>;
}) {
  const [resolvedParams, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ]);
  const clinicId = z.string().uuid().safeParse(resolvedParams.clinicId);
  if (!clinicId.success) notFound();
  let membership;
  try {
    membership = await requireClinicMembership(clinicId.data);
  } catch (error) {
    if (error instanceof ClinicAccessDeniedError) notFound();
    throw error;
  }
  const today = getClinicToday();
  const date = daySchema.safeParse(resolvedSearchParams.date ?? today);
  const selectedDate = date.success ? date.data : today;
  const parsedView = viewSchema.safeParse(resolvedSearchParams.view ?? "week");
  const selectedView: AppointmentCalendarView = parsedView.success
    ? parsedView.data
    : "week";
  const appointmentRange = getAppointmentCalendarRange(
    selectedDate,
    selectedView,
  );
  const [
    appointments,
    resourceData,
    requests,
    cancellationRequests,
    bookingSettings,
  ] = await Promise.all([
    measureServerOperation("appointments.calendar_range", () =>
      listClinicAppointmentsInRange(
        membership.clinicId,
        appointmentRange.startDate,
        appointmentRange.endDate,
      ),
    ),
    measureServerOperation("appointments.resources", () =>
      membership.role === ClinicRole.OWNER
        ? listScheduleResources(membership.clinicId)
        : listAppointmentResources(membership.clinicId),
    ),
    measureServerOperation("appointments.pending_requests", () =>
      listAppointmentRequests(membership.clinicId),
    ),
    measureServerOperation("appointments.patient_cancellation_requests", () =>
      listPatientAppointmentCancellationRequests(membership.clinicId),
    ),
    measureServerOperation("appointments.booking_settings", () =>
      getPublicBookingSettings(membership.clinicId),
    ),
  ]);
  const resources = {
    dentists: resourceData.dentists.filter((dentist) => dentist.active),
    chairs: resourceData.chairs.filter((chair) => chair.active),
  };
  const scheduleResources =
    membership.role === ClinicRole.OWNER
      ? resourceData
      : { dentists: [], chairs: [] };
  let prefill:
    | {
        patientId: string;
        patientName: string;
        treatmentVisitId: string;
        visitLabel: string;
        dueDate: string;
      }
    | undefined;
  const hasVisitPrefill =
    resolvedSearchParams.patientId !== undefined ||
    resolvedSearchParams.treatmentVisitId !== undefined;
  if (hasVisitPrefill) {
    const requestedPatientId = z
      .string()
      .uuid()
      .safeParse(resolvedSearchParams.patientId);
    const requestedVisitId = z
      .string()
      .uuid()
      .safeParse(resolvedSearchParams.treatmentVisitId);
    if (!requestedPatientId.success || !requestedVisitId.success) notFound();

    const appointmentPrefill = await getAppointmentPrefill(
      membership.clinicId,
      requestedPatientId.data,
      requestedVisitId.data,
    );
    if (!appointmentPrefill) notFound();
    const { patient, visit } = appointmentPrefill;

    prefill = {
      patientId: patient.id,
      patientName: patient.fullName,
      treatmentVisitId: visit.id,
      visitLabel: `${visit.treatmentPlan.name} · Visit ${visit.visitNumber}`,
      dueDate: toClinicDateInput(visit.dueDate),
    };
  }
  return (
    <AppShell activeSection="appointments" clinicId={membership.clinicId}>
      <div className="mx-auto max-w-6xl">
        <Link
          className="text-sm font-medium text-teal-800 hover:underline"
          href={`/clinic/${membership.clinicId}`}
        >
          ← Back to dashboard
        </Link>
        <header className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-teal-700">Clinic schedule</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
              Appointments
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Appointments are stored in this clinic&apos;s database and shown
              in Asia/Kolkata time.
            </p>
          </div>
          <a
            className="inline-flex h-10 items-center justify-center rounded-md border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            href={`/clinic/${membership.clinicId}/appointments/export?date=${encodeURIComponent(selectedDate)}&view=${selectedView}`}
          >
            Download calendar (.ics)
          </a>
        </header>

        <nav
          aria-label="Appointment workspace sections"
          className="mt-5 flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-3"
        >
          <Link
            className="inline-flex min-h-9 items-center px-2 text-sm font-medium text-teal-800 hover:underline"
            href="#appointment-calendar"
          >
            Calendar
          </Link>
          <Link
            className="inline-flex min-h-9 items-center px-2 text-sm font-medium text-teal-800 hover:underline"
            href="#online-booking"
          >
            Online booking requests
          </Link>
          <Link
            className="inline-flex min-h-9 items-center px-2 text-sm font-medium text-teal-800 hover:underline"
            href="#cancellation-requests"
          >
            Cancellation requests
          </Link>
          {membership.role === ClinicRole.OWNER && (
            <Link
              className="inline-flex min-h-9 items-center px-2 text-sm font-medium text-teal-800 hover:underline"
              href="#schedule-resources"
            >
              Schedule resources
            </Link>
          )}
        </nav>

        <div className="mt-6 scroll-mt-4" id="appointment-calendar">
          <AppointmentCalendar
            appointments={appointments.map((appointment) => ({
              id: appointment.id,
              patientId: appointment.patientId,
              treatmentVisitId: appointment.treatmentVisitId,
              scheduledAt: appointment.scheduledAt.toISOString(),
              durationMinutes: appointment.durationMinutes,
              dentistId: appointment.dentistId,
              chairId: appointment.chairId,
              dentistName: appointment.dentistName,
              chairLabel: appointment.chairLabel,
              type: appointment.type,
              status: appointment.status,
              notes: appointment.notes,
              patient: {
                id: appointment.patient.id,
                fullName: appointment.patient.fullName,
              },
              treatmentVisit: appointment.treatmentVisit
                ? {
                    visitNumber: appointment.treatmentVisit.visitNumber,
                    status: appointment.treatmentVisit.status,
                    treatmentPlan: {
                      name: appointment.treatmentVisit.treatmentPlan.name,
                    },
                  }
                : null,
            }))}
            chairs={resources.chairs}
            clinicId={membership.clinicId}
            date={selectedDate}
            dentists={resources.dentists}
            prefill={prefill}
            view={selectedView}
          />
        </div>

        <section
          className="mt-6 scroll-mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
          id="online-booking"
        >
          <h2 className="mb-4 text-lg font-semibold text-slate-900">
            Online booking
          </h2>
          {membership.role === ClinicRole.OWNER && bookingSettings && (
            <PublicBookingSettings
              clinicId={membership.clinicId}
              enabled={bookingSettings.publicBookingEnabled}
              slug={bookingSettings.publicBookingSlug}
            />
          )}
          {membership.role !== ClinicRole.OWNER && (
            <p className="mb-3 text-sm text-slate-600">
              Patients can request a time online. Review requests here; they are
              not confirmed automatically.
            </p>
          )}
          <div className="mt-4">
            <AppointmentRequestQueue
              clinicId={membership.clinicId}
              requests={requests}
            />
          </div>
        </section>

        <section
          className="mt-6 scroll-mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
          id="cancellation-requests"
        >
          <h2 className="mb-3 text-lg font-semibold text-slate-900">
            Patient cancellation requests
          </h2>
          <p className="mb-4 text-sm text-slate-600">
            Review patient requests here. Approving a request cancels the linked
            appointment; declining leaves it scheduled.
          </p>
          <PatientCancellationRequestQueue
            clinicId={membership.clinicId}
            requests={cancellationRequests}
          />
        </section>

        {membership.role === ClinicRole.OWNER && (
          <section
            id="schedule-resources"
            className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
          >
            <h2 className="mb-3 text-sm font-semibold text-slate-900">
              Schedule resources
            </h2>
            <ScheduleResourceForm
              chairs={scheduleResources.chairs}
              clinicId={membership.clinicId}
              dentists={scheduleResources.dentists}
            />
            <hr className="my-5 border-slate-100" />
          </section>
        )}
      </div>
    </AppShell>
  );
}
