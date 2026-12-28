"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  createClinic,
  type ClinicOnboardingState,
} from "@/features/onboarding/actions";
import { SubmitButton } from "@/features/onboarding/components/submit-button";
import {
  clinicOnboardingSchema,
  clinicRegistrationSteps,
  validateClinicRegistrationStep,
  type ClinicRegistrationDraft,
} from "@/features/onboarding/lib/validation";

const initialState: ClinicOnboardingState = {};

type FieldName = keyof ClinicRegistrationDraft;
type FieldErrors = Partial<Record<FieldName, string[]>>;

const initialDraft: ClinicRegistrationDraft = {
  name: "",
  phoneNumber: "",
  timeZone: "Asia/Kolkata",
  contactEmail: "",
  address: "",
};

type FieldProps = {
  name: FieldName;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  maxLength?: number;
};

function TextField({
  name,
  label,
  value,
  onChange,
  type = "text",
  required = false,
  hint,
  error,
  maxLength,
}: FieldProps) {
  const errorId = `${name}-error`;
  const hintId = `${name}-hint`;

  return (
    <div className="space-y-2">
      <label className="text-sm font-medium text-slate-700" htmlFor={name}>
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </label>
      <input
        aria-describedby={
          [error ? errorId : null, hint ? hintId : null]
            .filter(Boolean)
            .join(" ") || undefined
        }
        aria-invalid={Boolean(error)}
        autoComplete={name === "contactEmail" ? "email" : undefined}
        className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-red-400"
        id={name}
        maxLength={maxLength}
        name={name}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        type={type}
        value={value}
      />
      {hint && (
        <p className="text-xs leading-5 text-slate-500" id={hintId}>
          {hint}
        </p>
      )}
      {error && (
        <p className="text-xs font-medium text-red-700" id={errorId}>
          {error}
        </p>
      )}
    </div>
  );
}

export function OnboardingForm({ trialPlanName }: { trialPlanName?: string }) {
  const [state, formAction, pending] = useActionState(
    createClinic,
    initialState,
  );
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState(initialDraft);
  const [errors, setErrors] = useState<FieldErrors>({});

  const heading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (step !== previousStep.current) {
      heading.current?.focus();
      previousStep.current = step;
    }
  }, [step]);

  function update(name: FieldName, value: string) {
    setDraft((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  function next() {
    const issues = validateClinicRegistrationStep(step, draft);
    setErrors(issues);
    if (Object.keys(issues).length === 0) {
      setStep(step + 1);
    } else {
      requestAnimationFrame(() => {
        form.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
          ?.focus();
      });
    }
  }

  function goTo(target: number) {
    if (pending) return;
    setErrors({});
    setStep(target);
  }

  const field = (name: FieldName) => ({
    name,
    value: draft[name],
    onChange: (value: string) => update(name, value),
    error: errors[name]?.[0],
  });
  const reviewed = clinicOnboardingSchema.safeParse(draft);
  const reviewedPhone = reviewed.success
    ? reviewed.data.phoneNumber
    : draft.phoneNumber;

  return (
    <div className="space-y-6">
      <ol
        aria-label="Clinic registration progress"
        className="grid grid-cols-3 gap-2"
      >
        {clinicRegistrationSteps.map((label, index) => (
          <li
            key={label}
            aria-current={index === step ? "step" : undefined}
            className="space-y-2"
          >
            <div
              className={
                index <= step
                  ? "h-1.5 rounded-full bg-teal-700"
                  : "h-1.5 rounded-full bg-slate-200"
              }
            />
            <p className="text-xs font-medium text-slate-700">
              {index + 1}. {label}
            </p>
          </li>
        ))}
      </ol>
      <h2
        ref={heading}
        tabIndex={-1}
        className="text-lg font-semibold text-slate-900"
      >
        {clinicRegistrationSteps[step]}
      </h2>

      {state.formError && (
        <div
          role="alert"
          className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          <p>{state.formError}</p>
          {Object.entries(state.errors ?? {}).map(([name, messages]) => (
            <p key={name}>
              {name}: {messages?.join(" ")}
            </p>
          ))}
        </div>
      )}

      {step < 2 ? (
        <form
          ref={form}
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            next();
          }}
        >
          {step === 0 ? (
            <>
              <TextField
                {...field("name")}
                label="Clinic name"
                maxLength={160}
                required
              />
              <TextField
                {...field("timeZone")}
                label="Timezone"
                hint="Used for appointment dates and reminders."
                required
              />
            </>
          ) : (
            <>
              <TextField
                {...field("phoneNumber")}
                label="Clinic phone"
                hint="Enter an Indian mobile number, with or without +91."
                maxLength={18}
                type="tel"
                required
              />
              <TextField
                {...field("contactEmail")}
                label="Contact email (optional)"
                maxLength={254}
                type="email"
              />
              <div className="space-y-2">
                <label htmlFor="address" className="text-sm font-medium">
                  Clinic address (optional)
                </label>
                <textarea
                  id="address"
                  name="address"
                  maxLength={400}
                  rows={3}
                  value={draft.address}
                  onChange={(event) => update("address", event.target.value)}
                  aria-invalid={Boolean(errors.address)}
                  aria-describedby={
                    errors.address ? "address-error" : undefined
                  }
                  className="min-h-24 w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                {errors.address && (
                  <p id="address-error" className="text-xs text-red-700">
                    {errors.address[0]}
                  </p>
                )}
              </div>
            </>
          )}
          <div className="flex flex-wrap justify-between gap-3">
            {step > 0 && (
              <Button type="button" variant="outline" onClick={() => goTo(0)}>
                Back
              </Button>
            )}
            <Button type="submit" className="ml-auto">
              Continue
            </Button>
          </div>
        </form>
      ) : (
        <form action={formAction} className="space-y-5">
          <dl className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            {[
              ["Clinic name", draft.name.trim()],
              ["Clinic phone", reviewedPhone],
              ["Timezone", draft.timeZone],
              ["Contact email", draft.contactEmail.trim() || "Not provided"],
              ["Clinic address", draft.address.trim() || "Not provided"],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs font-medium text-slate-500">{label}</dt>
                <dd className="mt-1 break-words text-sm text-slate-900">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          {Object.entries(draft).map(([name, value]) => (
            <input key={name} name={name} value={value} type="hidden" />
          ))}
          <p className="text-sm leading-6 text-slate-600">
            You will be assigned the owner role.{" "}
            {trialPlanName ? (
              <>
                Your seven-day {trialPlanName} trial starts when you create your
                clinic. No card is needed. To continue after 168 hours, choose
                and authorize a paid subscription in Billing.
              </>
            ) : (
              "Next, choose a subscription plan. Creating a workspace does not authorize a payment."
            )}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => goTo(0)}
            >
              Edit clinic details
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => goTo(1)}
            >
              Edit contact details
            </Button>
          </div>
          {reviewed.success ? (
            <SubmitButton />
          ) : (
            <p role="alert" className="text-sm text-red-700">
              Review the clinic and contact details before submitting.
            </p>
          )}
        </form>
      )}
    </div>
  );
}
