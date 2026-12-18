import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { latestReplies } from "@/features/support/lib/latest-replies";

import { AppShell } from "@/components/layout/app-shell";
import { ClinicAccessDeniedError } from "@/features/auth/lib/authorization";
import { requireClinicMembership } from "@/features/auth/lib/server-auth";
import {
  submitSupportTicket,
  submitSupportTicketReply,
} from "@/features/support/actions";
import {
  listOwnSupportTickets,
  supportTicketsEnabled,
} from "@/features/support/lib/ticket-repository";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

const topics = [
  {
    title: "Signing in",
    detail:
      "Check that you are using your clinic account. Use password recovery if needed. Never share a password, sign-in link or verification code.",
  },
  {
    title: "Subscription and payments",
    detail:
      "Review your subscription status in Billing. If a payment appears pending, do not repeat the payment until its status has been checked.",
  },
  {
    title: "Clinic access",
    detail:
      "Ask your clinic owner to review your team membership and permissions. Do not use another team member's account.",
  },
  {
    title: "Reporting a technical issue",
    detail:
      "Record the date, time, feature affected and any displayed support reference. Remove patient information and credentials before sharing diagnostics.",
  },
];

export default async function ClinicSupportPage({
  params,
  searchParams,
}: {
  params: Promise<{ clinicId: string }>;
  searchParams: Promise<{ result?: string | string[] }>;
}) {
  const parsed = z
    .string()
    .uuid()
    .safeParse((await params).clinicId);
  if (!parsed.success) notFound();

  let membership;
  try {
    membership = await requireClinicMembership(parsed.data, {
      allowUnpaid: true,
      allowSuspended: true,
    });
  } catch (error) {
    if (error instanceof ClinicAccessDeniedError) notFound();
    throw error;
  }

  let tickets: Awaited<ReturnType<typeof listOwnSupportTickets>> | null = null;
  if (supportTicketsEnabled(process.env)) {
    try {
      tickets = await listOwnSupportTickets(prisma, membership);
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== "P2021"
      ) {
        throw error;
      }
    }
  }
  const result = (await searchParams).result;
  const messages: Record<string, string> = {
    created: "Review your submitted tickets below.",
    existing: "An active ticket already exists for this category.",
    limited: "The clinic has reached its daily ticket limit. Try again later.",
    denied: "Your clinic access is no longer active.",
    invalid: "Choose a valid category and priority.",
    unavailable: "Ticket submission is temporarily unavailable.",
    "reply-added": "Your support reply was added.",
  };
  const message =
    typeof result === "string" && Object.hasOwn(messages, result)
      ? messages[result]
      : null;

  return (
    <AppShell
      clinicId={membership.clinicId}
      activeSection="support"
      allowUnpaid
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <header>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
            Help centre
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Find guidance for your DentalFlow workspace, account and billing.
          </p>
        </header>
        <section
          aria-label="Common questions"
          className="grid gap-4 sm:grid-cols-2"
        >
          {topics.map((topic) => (
            <article
              key={topic.title}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <h2 className="font-semibold text-slate-900">{topic.title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {topic.detail}
              </p>
            </article>
          ))}
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Useful links</h2>
          <div className="mt-3 flex flex-wrap gap-4 text-sm font-medium text-teal-800">
            <Link
              className="underline"
              href={`/clinic/${membership.clinicId}/billing`}
            >
              Subscription and billing
            </Link>
            <Link className="underline" href="/product/faq">
              Product FAQ
            </Link>
          </div>
        </section>
        {tickets !== null && (
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-slate-900">Support tickets</h2>
            <p className="text-sm text-slate-600">
              Choose a category and priority. Do not submit patient information.
              Tickets are not monitored for medical emergencies.
            </p>
            {message && (
              <p role="status" className="text-sm">
                {message}
              </p>
            )}
            <form
              action={submitSupportTicket.bind(null, membership.clinicId)}
              className="grid gap-3 sm:grid-cols-2"
            >
              <label className="grid gap-1 text-sm">
                Category
                <select
                  name="category"
                  required
                  className="rounded-md border p-2"
                >
                  <option value="ACCOUNT">Account</option>
                  <option value="SUBSCRIPTION">Subscription</option>
                  <option value="WORKSPACE">Workspace</option>
                  <option value="TECHNICAL">Technical</option>
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                Priority
                <select
                  name="priority"
                  required
                  className="rounded-md border p-2"
                >
                  <option value="NORMAL">Normal</option>
                  <option value="HIGH">High</option>
                </select>
              </label>
              <button
                type="submit"
                className="rounded-md bg-teal-800 px-4 py-2 text-sm font-semibold text-white"
              >
                Submit ticket
              </button>
            </form>
            <h3 className="font-semibold">Your latest 50 tickets</h3>
            {tickets.length === 0 ? (
              <p className="text-sm text-slate-600">
                No tickets submitted yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200">
                {tickets.map((ticket) => (
                  <li
                    key={ticket.id}
                    id={"ticket-" + ticket.id}
                    className="scroll-mt-24 space-y-1 py-3 text-sm target:bg-teal-50"
                  >
                    <p className="font-medium">
                      {ticket.category} · {ticket.status.replaceAll("_", " ")}
                    </p>
                    <p className="break-all text-xs text-slate-600">
                      Reference: {ticket.id}
                    </p>
                    <p className="text-xs text-slate-600">
                      {ticket.priority} ·{" "}
                      {ticket.createdAt.toLocaleString("en-IN", {
                        timeZone: "Asia/Kolkata",
                      })}{" "}
                      IST
                    </p>
                    {ticket.transitions.length > 0 && (
                      <details className="pt-2">
                        <summary className="cursor-pointer font-medium">
                          Status history
                        </summary>
                        <ol className="mt-2 space-y-2 border-l pl-3 text-xs text-slate-600">
                          {ticket.transitions.map((event) => (
                            <li key={event.toStatus}>
                              {event.fromStatus.replaceAll("_", " ")} →{" "}
                              {event.toStatus.replaceAll("_", " ")} ·{" "}
                              {event.createdAt.toLocaleString("en-IN", {
                                timeZone: "Asia/Kolkata",
                              })}{" "}
                              IST
                            </li>
                          ))}
                        </ol>
                      </details>
                    )}
                    {ticket.replies.length > 0 && (
                      <details className="pt-2">
                        <summary className="cursor-pointer font-medium">
                          Conversation
                        </summary>
                        {ticket.replies.length > 50 && (
                          <p className="mt-2 text-xs text-slate-600">
                            Showing the latest 50 replies.
                          </p>
                        )}
                        <ol className="mt-2 space-y-3 border-l pl-3 text-xs">
                          {latestReplies(ticket.replies, 50).map((reply) => (
                            <li key={reply.id}>
                              <p className="font-semibold">
                                {reply.senderRole === "OPERATOR"
                                  ? "DentalFlow support"
                                  : "You"}
                              </p>
                              <p className="mt-1 whitespace-pre-wrap break-words">
                                {reply.body}
                              </p>
                              <p className="mt-1 text-slate-600">
                                {reply.createdAt.toLocaleString("en-IN", {
                                  timeZone: "Asia/Kolkata",
                                })}{" "}
                                IST
                              </p>
                            </li>
                          ))}
                        </ol>
                      </details>
                    )}
                    {ticket.status !== "CLOSED" && (
                      <form
                        action={submitSupportTicketReply.bind(
                          null,
                          membership.clinicId,
                        )}
                        className="grid gap-2 pt-2"
                      >
                        <input
                          type="hidden"
                          name="ticketId"
                          value={ticket.id}
                        />
                        <input
                          type="hidden"
                          name="idempotencyKey"
                          value={randomUUID()}
                        />
                        <label className="grid gap-1">
                          <span className="font-medium">Reply</span>
                          <textarea
                            name="body"
                            required
                            maxLength={4000}
                            rows={3}
                            className="rounded-md border border-slate-300 px-3 py-2"
                          />
                        </label>
                        <button
                          type="submit"
                          className="min-h-11 rounded-md border border-teal-700 px-3 text-sm font-semibold text-teal-800"
                        >
                          Send reply
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="font-semibold text-slate-900">Need more help?</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            {tickets === null
              ? "In-app ticket submission is not available yet. "
              : "Ticket submission does not guarantee a response time. "}
            Use your existing approved support channel, if provided. Do not send
            patient records, clinical details, payment credentials or passwords.
          </p>
        </section>
      </div>
    </AppShell>
  );
}
