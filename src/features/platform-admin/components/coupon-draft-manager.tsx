"use client";

import { useActionState } from "react";

import { DENTALFLOW_COMMERCIAL_PLANS } from "@/features/billing/lib/billing-commercial-plans";

import {
  activateCouponDraftAction,
  retireCouponDraftAction,
  saveCouponDraftAction,
} from "../coupon-draft-actions";

type Draft = {
  code: string;
  version: number;
  actorUserId: string;
  percent: number;
  state: string;
  planCodes: string[];
  createdAt: string;
  startsAt: string;
  endsAt: string;
  maxRedemptions: number;
  firstSubscriptionOnly: boolean;
};

const initial = { ok: false, message: "" };
const field = "min-h-11 rounded-lg border border-slate-300 px-3";

function RetireDraft({ draft }: { draft: Draft }) {
  const [state, action, pending] = useActionState(
    retireCouponDraftAction,
    initial,
  );
  return (
    <form action={action} className="mt-3 space-y-2">
      <input type="hidden" name="code" value={draft.code} />
      <input type="hidden" name="expectedVersion" value={draft.version} />
      <label className="flex gap-2 text-sm">
        <input type="checkbox" name="confirmed" value="true" required />
        Confirm retirement for new checkouts
      </label>
      <button
        className="rounded-lg border border-red-300 px-3 py-2 text-red-800"
        disabled={pending}
      >
        {pending ? "Retiring…" : "Retire coupon"}
      </button>
      <p role="status" className="text-sm">
        {state.message}
      </p>
    </form>
  );
}

function ActivateDraft({ draft }: { draft: Draft }) {
  const [state, action, pending] = useActionState(
    activateCouponDraftAction,
    initial,
  );
  return (
    <form action={action} className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
      <input type="hidden" name="code" value={draft.code} />
      <label className="grid gap-1 text-sm">
        Verified Razorpay Test offer ID
        <input
          className={field}
          name="providerOfferId"
          pattern="offer_[A-Za-z0-9]+"
          placeholder="offer_xxxxxxxxx"
          required
        />
      </label>
      <label className="flex items-end gap-2 pb-2 text-sm">
        <input type="checkbox" name="confirmed" value="true" required />
        Confirm staging activation
      </label>
      <button
        className="rounded-lg border border-teal-300 px-3 py-2 text-teal-900"
        disabled={pending}
      >
        {pending ? "Verifying…" : "Activate in Test Mode"}
      </button>
      <p role="status" className="text-sm">
        {state.message}
      </p>
    </form>
  );
}

export function CouponDraftManager({
  drafts,
  today,
}: {
  drafts: Draft[];
  today: string;
}) {
  const [state, action, pending] = useActionState(
    saveCouponDraftAction,
    initial,
  );
  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="text-lg font-semibold">Saved coupon drafts</h2>
      <p className="mt-2 text-sm text-slate-600">
        Staging only. Drafts require explicit activation before checkout use.
        Retirement blocks new checkouts without changing existing agreements.
      </p>
      <form action={action} className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="grid gap-2 text-sm">
          Coupon code
          <input className={field} name="code" maxLength={32} required />
        </label>
        <label className="grid gap-2 text-sm">
          Discount percent
          <input
            className={field}
            name="percent"
            type="number"
            min={1}
            max={50}
            required
          />
        </label>
        <label className="grid gap-2 text-sm">
          Starts on (IST)
          <input
            className={field}
            name="startsOn"
            type="date"
            defaultValue={today}
            required
          />
        </label>
        <label className="grid gap-2 text-sm">
          Ends on (IST, inclusive)
          <input
            className={field}
            name="endsOn"
            type="date"
            defaultValue={today}
            required
          />
        </label>
        <label className="grid gap-2 text-sm">
          Redemption limit
          <input
            className={field}
            name="maxRedemptions"
            type="number"
            min={1}
            max={10000}
            defaultValue={100}
            required
          />
        </label>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Eligible plans</legend>
          {DENTALFLOW_COMMERCIAL_PLANS.map((plan) => (
            <label key={plan.code} className="flex gap-2 text-sm">
              <input type="checkbox" name="planCodes" value={plan.code} />
              {plan.displayName} · {plan.interval.toLowerCase()}
            </label>
          ))}
        </fieldset>
        <label className="flex gap-2 text-sm">
          <input type="checkbox" name="firstOnly" value="true" defaultChecked />
          First subscription only
        </label>
        <label className="flex gap-2 text-sm">
          <input type="checkbox" name="confirmed" value="true" required />
          Confirm this is a non-redeemable draft
        </label>
        <button
          className="rounded-lg bg-teal-800 px-4 py-3 font-semibold text-white disabled:opacity-60"
          disabled={pending}
        >
          {pending ? "Saving…" : "Save draft"}
        </button>
        <p role="status" className="text-sm">
          {state.message}
        </p>
      </form>
      <h3 className="mt-8 font-semibold">Recent revisions (up to 100)</h3>
      {drafts.length === 0 && (
        <p className="mt-2 text-sm text-slate-600">No saved drafts.</p>
      )}
      <ul className="mt-3 grid gap-3">
        {drafts.map((draft) => (
          <li
            key={draft.code + ":" + draft.version}
            className="rounded-xl border border-slate-200 p-4"
          >
            <p className="font-semibold">
              {draft.code} · {draft.percent}% · {draft.state}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              Revision {draft.version} · {draft.createdAt}
            </p>
            <p className="break-words text-sm">Actor: {draft.actorUserId}</p>
            <p className="text-sm">{draft.planCodes.join(", ")}</p>
            <p className="text-sm">
              {draft.startsAt} – {draft.endsAt} (exclusive)
            </p>
            <p className="text-sm">
              Limit: {draft.maxRedemptions} ·{" "}
              {draft.firstSubscriptionOnly
                ? "First subscription"
                : "Any history"}
            </p>
            {draft.state === "DRAFT" &&
              !drafts.some(
                (entry) =>
                  entry.code === draft.code && entry.version > draft.version,
              ) && (
                <>
                  <ActivateDraft draft={draft} />
                  <RetireDraft draft={draft} />
                </>
              )}
          </li>
        ))}
      </ul>
    </section>
  );
}
