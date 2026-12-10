import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { AppShell } from "@/components/layout/app-shell";
import { ClinicAccessDeniedError } from "@/features/auth/lib/authorization";
import { requireClinicMembership } from "@/features/auth/lib/server-auth";
import {
  notificationCentreEnabled,
  readNotificationCentre,
} from "@/features/notifications/lib/notification-centre";
import { supportTicketsEnabled } from "@/features/support/lib/ticket-repository";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export default async function NotificationCentre({
  params,
}: {
  params: Promise<{ clinicId: string }>;
}) {
  if (!notificationCentreEnabled(process.env)) notFound();
  const parsed = z
    .string()
    .uuid()
    .safeParse((await params).clinicId);
  if (!parsed.success) notFound();

  let membership;
  try {
    membership = await requireClinicMembership(parsed.data, {
      allowUnpaid: true,
    });
  } catch (error) {
    if (error instanceof ClinicAccessDeniedError) notFound();
    throw error;
  }
  const data = await readNotificationCentre(prisma, membership, {
    supportEnabled: supportTicketsEnabled(process.env),
    now: new Date(),
  });
  const base = `/clinic/${membership.clinicId}`;

  return (
    <AppShell clinicId={membership.clinicId} allowUnpaid>
      <div className="mx-auto max-w-3xl space-y-5">
        <header>
          <h1 className="text-3xl font-semibold tracking-tight">
            Notifications
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Current reminders and recent recorded activity for your clinic. No
            messages are sent by this view.
          </p>
        </header>
        {data.reminder && (
          <section className="rounded-xl border border-teal-200 bg-teal-50 p-5">
            <h2 className="font-semibold">{data.reminder.title}</h2>
            <p className="mt-2 text-sm">{data.reminder.detail}</p>
            {data.reminder.date && (
              <p className="mt-2 text-sm">
                {dateFormat.format(data.reminder.date)} IST
              </p>
            )}
            <Link
              className="mt-3 inline-block text-sm font-medium underline"
              href={base + "/billing"}
            >
              Review billing
            </Link>
          </section>
        )}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Recent activity</h2>
          <p className="mt-1 text-xs text-slate-600">
            Latest 30 matching events from the past 30 days.
          </p>
          {data.events.length === 0 ? (
            <p className="mt-5 text-sm text-slate-600">No recent activity.</p>
          ) : (
            <ul className="mt-3 divide-y">
              {data.events.map((event) => (
                <li key={event.key} className="space-y-2 py-4">
                  <p className="text-sm font-medium">{event.title}</p>
                  <p className="break-words text-xs text-slate-600">
                    {event.detail}
                  </p>
                  <p className="text-xs text-slate-600">
                    {dateFormat.format(event.createdAt)} IST
                  </p>
                  <Link
                    className="text-sm font-medium text-teal-800 underline"
                    href={base + "/" + event.section}
                  >
                    View {event.section}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {!data.supportAvailable && (
            <p className="mt-4 text-xs text-slate-600">
              Support updates are not enabled in this environment.
            </p>
          )}
        </section>
      </div>
    </AppShell>
  );
}
