"use client";

import { useActionState } from "react";

import type {
  ClinicFeatureFlagKey,
  ClinicFeatureFlagState,
} from "@/features/feature-flags/lib/clinic-feature-flags";
import { clinicFeatureFlagKeys } from "@/features/feature-flags/lib/clinic-feature-flags";

import {
  changeClinicFeatureFlag,
  type ClinicFeatureFlagActionState,
} from "../clinic-feature-flag-actions";

const initialState: ClinicFeatureFlagActionState = { status: "", message: "" };

const labels: Record<ClinicFeatureFlagKey, string> = {
  CLINIC_SETUP_GUIDANCE: "Setup guidance",
  PLATFORM_CAMPAIGNS: "Platform campaigns",
};

function FeatureFlagTransitionForm({
  clinicId,
  flagKey,
  state,
}: Readonly<{
  clinicId: string;
  flagKey: ClinicFeatureFlagKey;
  state: ClinicFeatureFlagState;
}>) {
  const [result, action, pending] = useActionState(
    changeClinicFeatureFlag,
    initialState,
  );
  const enabled = !state.enabled;

  return (
    <form action={action} className="space-y-2 border-t border-slate-100 pt-3">
      <input name="clinicId" type="hidden" value={clinicId} />
      <input name="flagKey" type="hidden" value={flagKey} />
      <input name="expectedVersion" type="hidden" value={state.version} />
      <input
        name="wasEnabled"
        type="hidden"
        value={state.enabled ? "true" : "false"}
      />
      <input name="enabled" type="hidden" value={enabled ? "true" : "false"} />
      <p className="font-medium">{labels[flagKey]}</p>
      {enabled ? (
        <label className="grid gap-1 text-xs text-slate-700">
          Expires at end of day (India time)
          <input
            className="min-h-10 rounded-md border border-slate-300 px-2 text-sm"
            name="expiresOn"
            required
            type="date"
          />
        </label>
      ) : (
        <input name="expiresOn" type="hidden" value="" />
      )}
      <label className="grid gap-1 text-xs text-slate-700">
        Reason
        <select
          className="min-h-10 rounded-md border border-slate-300 bg-white px-2 text-sm"
          name="reason"
          required
        >
          {enabled ? (
            <>
              <option value="PILOT">Pilot rollout</option>
              <option value="EXPANSION">Rollout expansion</option>
            </>
          ) : (
            <>
              <option value="PAUSE">Pause rollout</option>
              <option value="COMPLETED">Completed or retired</option>
            </>
          )}
        </select>
      </label>
      <label className="flex items-start gap-2 text-xs leading-5 text-slate-600">
        <input
          className="mt-1"
          name="confirmed"
          required
          type="checkbox"
          value="true"
        />
        <span>
          Confirm {enabled ? "enabling" : "disabling"} this clinic feature.
        </span>
      </label>
      <button
        className="min-h-10 rounded-md bg-slate-800 px-3 text-sm font-semibold text-white hover:bg-slate-900 disabled:opacity-60"
        disabled={pending}
        type="submit"
      >
        {pending ? "Saving…" : enabled ? "Enable flag" : "Disable flag"}
      </button>
      {result.message && (
        <p
          aria-live="polite"
          className={
            result.status === "error"
              ? "text-xs text-red-800"
              : "text-xs text-teal-800"
          }
          role={result.status === "error" ? "alert" : "status"}
        >
          {result.message}
        </p>
      )}
    </form>
  );
}

export function ClinicFeatureFlagControl({
  clinicId,
  featureFlags,
}: Readonly<{
  clinicId: string;
  featureFlags: Record<ClinicFeatureFlagKey, ClinicFeatureFlagState>;
}>) {
  return (
    <div className="min-w-60 space-y-3">
      {clinicFeatureFlagKeys.map((flagKey) => {
        const state = featureFlags[flagKey];
        return (
          <div className="text-sm" key={flagKey}>
            <p className="text-xs text-slate-600">
              {labels[flagKey]}: {state.enabled ? "Enabled" : "Disabled"}
              {state.enabled && state.expiresAt
                ? ` until ${new Intl.DateTimeFormat("en-IN", {
                    dateStyle: "medium",
                    timeZone: "Asia/Kolkata",
                  }).format(state.expiresAt)}`
                : ""}
            </p>
            <FeatureFlagTransitionForm
              clinicId={clinicId}
              flagKey={flagKey}
              state={state}
            />
          </div>
        );
      })}
    </div>
  );
}
