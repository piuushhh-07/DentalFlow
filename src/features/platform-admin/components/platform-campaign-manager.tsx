"use client";

import { useActionState } from "react";

import {
  cancelPlatformCampaignAction,
  createPlatformCampaignAction,
  type PlatformCampaignActionState,
} from "../platform-campaign-actions";
import type { PlatformCampaign } from "@/features/platform-campaigns/lib/platform-campaigns";

const initialState: PlatformCampaignActionState = { status: "", message: "" };

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});

function CampaignCancelForm({
  campaign,
  now,
}: Readonly<{ campaign: PlatformCampaign; now: string }>) {
  const [state, action, pending] = useActionState(
    cancelPlatformCampaignAction,
    initialState,
  );
  const canCancel =
    campaign.state === "PUBLISHED" &&
    campaign.endsAt.getTime() > new Date(now).getTime();

  if (!canCancel) return null;

  return (
    <form action={action} className="mt-4 max-w-sm space-y-3">
      <input name="campaignId" type="hidden" value={campaign.campaignId} />
      <input name="expectedVersion" type="hidden" value={campaign.version} />
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input
          className="mt-1"
          name="confirmed"
          required
          type="checkbox"
          value="true"
        />
        <span>Confirm cancellation and remove it from clinic dashboards.</span>
      </label>
      <button
        className="min-h-10 rounded-lg border border-red-300 px-3 text-sm font-semibold text-red-800 hover:bg-red-50 disabled:opacity-60"
        disabled={pending}
        type="submit"
      >
        {pending ? "Cancelling…" : "Cancel campaign"}
      </button>
      {state.message && (
        <p
          aria-live="polite"
          className={
            state.status === "error"
              ? "text-sm text-red-800"
              : "text-sm text-teal-800"
          }
          role={state.status === "error" ? "alert" : "status"}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}

export function PlatformCampaignManager({
  campaigns,
  todayInIndia,
  now,
}: Readonly<{
  campaigns: PlatformCampaign[];
  todayInIndia: string;
  now: string;
}>) {
  const [state, action, pending] = useActionState(
    createPlatformCampaignAction,
    initialState,
  );

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <section className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Create a campaign</h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">
          Announcements and promotions are informational only. They never change
          plan prices, subscriptions or billing.
        </p>
        <form action={action} className="mt-5 grid gap-4">
          <label className="grid gap-2 text-sm font-medium">
            Campaign type
            <select
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-3"
              name="kind"
              required
            >
              <option value="ANNOUNCEMENT">Announcement</option>
              <option value="PROMOTION">Promotion (informational)</option>
            </select>
          </label>
          <label className="grid gap-2 text-sm font-medium">
            Title
            <input
              className="min-h-11 rounded-lg border border-slate-300 px-3"
              maxLength={120}
              minLength={3}
              name="title"
              required
            />
          </label>
          <label className="grid gap-2 text-sm font-medium">
            Message
            <textarea
              className="min-h-28 rounded-lg border border-slate-300 p-3"
              maxLength={1000}
              minLength={3}
              name="body"
              required
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-2 text-sm font-medium">
              Starts on (India time)
              <input
                className="min-h-11 rounded-lg border border-slate-300 px-3"
                min={todayInIndia}
                name="startsOn"
                required
                type="date"
              />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              Ends on (India time)
              <input
                className="min-h-11 rounded-lg border border-slate-300 px-3"
                min={todayInIndia}
                name="endsOn"
                required
                type="date"
              />
            </label>
          </div>
          <button
            className="min-h-11 rounded-lg bg-teal-800 px-4 font-semibold text-white hover:bg-teal-900 disabled:opacity-60"
            disabled={pending}
            type="submit"
          >
            {pending ? "Saving…" : "Create campaign"}
          </button>
          {state.message && (
            <p
              aria-live="polite"
              className={
                state.status === "error"
                  ? "text-sm text-red-800"
                  : "text-sm text-teal-800"
              }
              role={state.status === "error" ? "alert" : "status"}
            >
              {state.message}
            </p>
          )}
        </form>
      </section>

      <section>
        <h2 className="text-lg font-semibold">Campaign history</h2>
        <p className="mt-1 text-sm text-slate-600">
          New revisions are append-only. To change copy, cancel the current
          campaign and create a replacement.
        </p>
        {campaigns.length === 0 ? (
          <p className="mt-5 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
            No campaigns have been created.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {campaigns.map((campaign) => {
              const status =
                campaign.state === "CANCELLED"
                  ? "Cancelled"
                  : campaign.startsAt.getTime() > new Date(now).getTime()
                    ? "Scheduled"
                    : campaign.endsAt.getTime() > new Date(now).getTime()
                      ? "Live"
                      : "Ended";
              return (
                <li
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                  key={campaign.campaignId}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
                      {campaign.kind === "PROMOTION"
                        ? "Promotion · informational"
                        : "Announcement"}
                    </p>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                      {status}
                    </span>
                  </div>
                  <h3 className="mt-2 text-base font-semibold">
                    {campaign.title}
                  </h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                    {campaign.body}
                  </p>
                  <p className="mt-3 text-xs text-slate-600">
                    {dateFormat.format(campaign.startsAt)} –{" "}
                    {dateFormat.format(campaign.endsAt)} · Revision{" "}
                    {campaign.version}
                  </p>
                  <CampaignCancelForm campaign={campaign} now={now} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
