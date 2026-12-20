import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { latestReplies } from "@/features/support/lib/latest-replies";

import {
  addSupportTicketReply,
  updateSupportTicketStatus,
} from "@/features/platform-admin/support-actions";
import { nextSupportStatus } from "@/features/platform-admin/lib/support-transition";
import { supportQueueHref } from "@/features/platform-admin/lib/support-queue";
import { loadSupportQueue } from "@/features/platform-admin/lib/support-queue-loader";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Platform support queue",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export default async function SupportQueuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const values = await searchParams;
  const { filters, rows, page, hasNext } = await loadSupportQueue(values);
  const canWrite =
    process.env.DENTALFLOW_PLATFORM_SUPPORT_WRITES_ENABLED === "true";
  const messages: Record<string, string> = {
    updated: "Ticket status updated.",
    stale: "Ticket changed or no longer exists. Review the current status.",
    denied: "Support access has been revoked.",
    invalid: "Invalid status transition.",
    unavailable: "Ticket update unavailable. Review the current status.",
    "reply-added": "Support reply recorded.",
  };
  const result = values.result;
  const message =
    typeof result === "string" && Object.hasOwn(messages, result)
      ? messages[result]
      : null;
  return (
    <main className="min-h-screen bg-slate-50 p-5 text-slate-900 sm:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header>
          <p className="text-sm font-semibold text-teal-800">
            DentalFlow platform operations
          </p>
          <h1 className="mt-2 text-3xl font-semibold">Support queue</h1>
          <p className="mt-2 text-sm text-slate-600">
            Verified support agent and MFA required. No clinical records or
            requester contact fields are selected. Do not include patient
            information, contact details or credentials in replies.
          </p>
        </header>
        <form
          action="/platform-admin/support"
          method="get"
          className="grid gap-4 rounded-xl border bg-white p-5 sm:grid-cols-3"
        >
          <label className="grid gap-2 text-sm">
            Status
            <select
              name="status"
              defaultValue={filters.status}
              className="min-h-11 rounded-md border px-3"
            >
              {["ALL", "OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].map(
                (status) => (
                  <option key={status} value={status}>
                    {status.replaceAll("_", " ")}
                  </option>
                ),
              )}
            </select>
          </label>
          <label className="grid gap-2 text-sm">
            Priority
            <select
              name="priority"
              defaultValue={filters.priority}
              className="min-h-11 rounded-md border px-3"
            >
              <option value="ALL">All priorities</option>
              <option value="NORMAL">Normal</option>
              <option value="HIGH">High</option>
            </select>
          </label>
          <label className="grid gap-2 text-sm">
            Category
            <select
              name="category"
              defaultValue={filters.category}
              className="min-h-11 rounded-md border px-3"
            >
              <option value="ALL">All categories</option>
              <option value="ACCOUNT">Account</option>
              <option value="SUBSCRIPTION">Subscription</option>
              <option value="WORKSPACE">Workspace</option>
              <option value="TECHNICAL">Technical</option>
            </select>
          </label>
          <label className="grid gap-2 text-sm">
            Clinic reference (optional)
            <input
              name="clinicId"
              defaultValue={filters.clinicId}
              maxLength={36}
              className="min-h-11 rounded-md border px-3"
            />
          </label>
          <label className="grid gap-2 text-sm">
            Ticket reference (optional)
            <input
              name="ticketId"
              defaultValue={filters.ticketId}
              maxLength={36}
              className="min-h-11 rounded-md border px-3"
            />
          </label>
          <button
            type="submit"
            className="min-h-11 rounded-md bg-teal-800 px-4 text-white"
          >
            Apply filters
          </button>
        </form>
        <section className="rounded-xl border bg-white p-5">
          <h2 className="font-semibold">Matching tickets · Page {page}</h2>
          <p className="mt-1 text-sm text-slate-600">
            Up to 50 tickets per page. High priority first, then oldest tickets
            within each priority.
          </p>
          {message && (
            <p role="status" className="mt-3 text-sm">
              {message}
            </p>
          )}
          {rows.length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">No matching tickets.</p>
          ) : (
            <ul className="mt-3 divide-y">
              {rows.map((row) => (
                <li key={row.id} className="space-y-2 py-4 text-sm">
                  <p className="font-medium">
                    {row.category} · {row.priority} ·{" "}
                    {row.status.replaceAll("_", " ")}
                  </p>
                  <p className="break-all">Ticket: {row.id}</p>
                  <p className="break-all">Clinic: {row.clinicId}</p>
                  <p className="text-slate-600">
                    {dateFormat.format(row.createdAt)} IST
                  </p>
                  {row.transitions.length > 0 && (
                    <details>
                      <summary className="cursor-pointer font-medium">
                        Audited activity
                      </summary>
                      <ol className="mt-2 space-y-3 border-l pl-3 text-xs">
                        {row.transitions.map((event) => (
                          <li key={event.toStatus}>
                            <p>
                              {event.fromStatus.replaceAll("_", " ")} →{" "}
                              {event.toStatus.replaceAll("_", " ")}
                            </p>
                            <p>{dateFormat.format(event.createdAt)} IST</p>
                            <p className="break-all">
                              Operator: {event.actorUserId}
                            </p>
                          </li>
                        ))}
                      </ol>
                    </details>
                  )}
                  {row.replies.length > 0 && (
                    <details>
                      <summary className="cursor-pointer font-medium">
                        Latest conversation replies
                      </summary>
                      {row.replies.length > 20 && (
                        <p className="mt-2 text-xs text-slate-600">
                          Showing the latest 20 replies.
                        </p>
                      )}
                      <ol className="mt-2 space-y-3 border-l pl-3 text-xs">
                        {latestReplies(row.replies, 20).map((reply) => (
                          <li key={reply.id}>
                            <p className="whitespace-pre-wrap break-words">
                              {reply.body}
                            </p>
                            <p className="mt-1 text-slate-600">
                              {dateFormat.format(reply.createdAt)} IST ·{" "}
                              {reply.senderRole === "OPERATOR"
                                ? "Operator"
                                : "Customer"}{" "}
                              · {reply.actorUserId}
                            </p>
                          </li>
                        ))}
                      </ol>
                    </details>
                  )}
                  {canWrite && row.status !== "CLOSED" && (
                    <form action={addSupportTicketReply} className="grid gap-2">
                      <input type="hidden" name="ticketId" value={row.id} />
                      <input
                        type="hidden"
                        name="idempotencyKey"
                        value={randomUUID()}
                      />
                      <label className="grid gap-1">
                        <span className="font-medium">Operator reply</span>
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
                        className="min-h-11 rounded-md bg-slate-900 px-3 text-white"
                      >
                        Record audited reply
                      </button>
                    </form>
                  )}
                  {canWrite && nextSupportStatus(row.status) && (
                    <form action={updateSupportTicketStatus}>
                      <input type="hidden" name="ticketId" value={row.id} />
                      <input
                        type="hidden"
                        name="fromStatus"
                        value={row.status}
                      />
                      <input
                        type="hidden"
                        name="toStatus"
                        value={nextSupportStatus(row.status) ?? ""}
                      />
                      <button
                        type="submit"
                        className="min-h-11 rounded-md border px-3 font-medium"
                      >
                        Advance to{" "}
                        {nextSupportStatus(row.status)?.replaceAll("_", " ")}
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
          <nav
            aria-label="Support queue pagination"
            className="mt-4 flex flex-wrap items-center gap-4 text-sm"
          >
            {page > 1 && (
              <Link
                href={supportQueueHref(filters, page - 1)}
                className="underline"
              >
                Previous page
              </Link>
            )}
            {hasNext && (
              <Link
                href={supportQueueHref(filters, page + 1)}
                className="underline"
              >
                Next page
              </Link>
            )}
            <Link href="/platform-admin/support" className="underline">
              Reset filters
            </Link>
          </nav>
          <p className="mt-4 text-sm text-slate-600">
            {canWrite
              ? "Status changes and operator replies are append-only and audited."
              : "Status changes and replies are disabled."}
          </p>
        </section>
      </div>
    </main>
  );
}
