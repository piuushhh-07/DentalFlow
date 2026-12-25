"use client";

import { useActionState } from "react";

import {
  changeClinicAccess,
  type ClinicAccessActionState,
} from "../clinic-access-actions";

const initialState: ClinicAccessActionState = { status: "", message: "" };

export function ClinicAccessControl({
  clinicId,
  suspended,
  version,
}: Readonly<{
  clinicId: string;
  suspended: boolean;
  version: number;
}>) {
  const [state, action, pending] = useActionState(
    changeClinicAccess,
    initialState,
  );
  const targetSuspended = !suspended;
  const label = targetSuspended ? "Suspend clinic" : "Reactivate clinic";

  return (
    <form action={action} className="min-w-52 space-y-2">
      <input name="clinicId" type="hidden" value={clinicId} />
      <input name="expectedVersion" type="hidden" value={version} />
      <input
        name="wasSuspended"
        type="hidden"
        value={suspended ? "true" : "false"}
      />
      <input
        name="suspended"
        type="hidden"
        value={targetSuspended ? "true" : "false"}
      />
      <label className="sr-only" htmlFor={`reason-${clinicId}`}>
        Reason to {targetSuspended ? "suspend" : "reactivate"} this clinic
      </label>
      <select
        className="min-h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm"
        defaultValue=""
        id={`reason-${clinicId}`}
        name="reason"
        required
      >
        <option value="" disabled>
          Select a reason
        </option>
        {targetSuspended ? (
          <>
            <option value="SECURITY">Security concern</option>
            <option value="POLICY">Policy review</option>
            <option value="OWNER_REQUEST">Owner request</option>
          </>
        ) : (
          <>
            <option value="RESOLVED">Issue resolved</option>
            <option value="OWNER_REQUEST">Owner request</option>
          </>
        )}
      </select>
      <label className="flex items-start gap-2 text-xs leading-5 text-slate-600">
        <input
          className="mt-1"
          name="confirmed"
          type="checkbox"
          value="true"
          required
        />
        <span>
          Confirm {targetSuspended ? "access suspension" : "reactivation"}.
          {targetSuspended &&
            " Patient and staff workspace access will be blocked; billing and support remain available."}
        </span>
      </label>
      <button
        className={
          targetSuspended
            ? "min-h-10 rounded-md bg-red-700 px-3 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60"
            : "min-h-10 rounded-md bg-teal-800 px-3 text-sm font-semibold text-white hover:bg-teal-900 disabled:opacity-60"
        }
        disabled={pending}
        type="submit"
      >
        {pending ? "Saving…" : label}
      </button>
      {state.message && (
        <p
          aria-live="polite"
          className={
            state.status === "error"
              ? "text-xs text-red-800"
              : "text-xs text-teal-800"
          }
          role={state.status === "error" ? "alert" : "status"}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
