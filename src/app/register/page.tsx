import Link from "next/link";

import { AuthShell } from "@/features/auth/components/auth-shell";
import {
  AuthPasswordInput,
  AuthSubmitButton,
} from "@/features/auth/components/auth-form-controls";
import {
  registerClinicOwner,
  resendOwnerVerification,
} from "@/features/auth/register-owner-action";
import { registrationCallback } from "@/features/auth/lib/owner-registration";
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
} from "@/features/auth/lib/password-policy";
import { registrationInterest } from "@/features/marketing/lib/registration-interest";

export const dynamic = "force-dynamic";

const statusMessages: Record<string, string> = {
  submitted:
    "If registration is available for this address, check your inbox for a confirmation link. Already registered? Sign in instead.",
  invalid:
    "Enter a valid email and matching passwords within the limits below.",
  resend: "Enter your registration email to request a fresh confirmation link.",
  "resend-submitted":
    "If confirmation is pending for this address, a new link may arrive. Check your spam folder too.",
  "resend-invalid": "Enter a valid registration email address.",
  "resend-rate-limited": "Too many requests. Please try again later.",
  unavailable: "Registration is temporarily unavailable.",
  "rate-limited": "Too many requests. Please try again later.",
};

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; plan?: string | string[] }>;
}) {
  const { status, plan } = await searchParams;
  const interest = registrationInterest(plan);
  const price = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  });
  const message =
    status && Object.prototype.hasOwnProperty.call(statusMessages, status)
      ? statusMessages[status]
      : null;
  const enabled = Boolean(registrationCallback(process.env));
  const resendMode =
    status === "resend" ||
    status === "resend-submitted" ||
    status === "resend-invalid" ||
    status === "resend-rate-limited";

  return (
    <AuthShell
      title={resendMode ? "Verify your email" : "Create your account"}
      description="Register, verify your email and set up your clinic."
    >
      {!resendMode && status !== "submitted" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Your clinic journey</h2>
          {interest && (
            <div className="mt-3 rounded-xl bg-teal-50 p-4 text-sm text-teal-900">
              <p className="font-semibold">{interest.displayName}</p>
              <p className="mt-1">
                {price.format(interest.amountMinor / 100)} /{" "}
                {interest.interval === "YEAR" ? "year" : "month"}
              </p>
              <p className="mt-2">
                Plan of interest only. Confirm your available plan and payment
                terms after clinic setup. No subscription is activated here.
              </p>
            </div>
          )}
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-slate-600">
            <li>Create and verify your account.</li>
            <li>Register your clinic.</li>
            <li>Confirm your subscription in Billing.</li>
          </ol>
          <Link
            className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-teal-800 underline"
            href="/product/pricing"
          >
            {interest ? "Compare other plans" : "Compare plans"}
          </Link>
        </section>
      )}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        {message && (
          <p
            role="status"
            className="mb-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-700"
          >
            {message}
          </p>
        )}
        {enabled && resendMode ? (
          <form action={resendOwnerVerification} className="space-y-4">
            <label
              htmlFor="resend-email"
              className="block text-sm font-medium text-slate-700"
            >
              Registration email
            </label>
            <input
              id="resend-email"
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <AuthSubmitButton
              label="Resend confirmation"
              pendingLabel="Sending request..."
            />
            <p className="text-xs text-slate-600">
              Allow time for delivery before requesting another email.
            </p>
          </form>
        ) : enabled && status !== "submitted" ? (
          <form action={registerClinicOwner} className="space-y-4">
            <div className="space-y-2">
              <label
                htmlFor="email"
                className="text-sm font-medium text-slate-700"
              >
                Email address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
                required
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <AuthPasswordInput
              id="password"
              name="password"
              label="Password"
              autoComplete="new-password"
              minLength={PASSWORD_MIN_LENGTH}
              maxLength={PASSWORD_MAX_BYTES}
            />
            <AuthPasswordInput
              id="confirmation"
              name="confirmation"
              label="Confirm password"
              autoComplete="new-password"
              minLength={PASSWORD_MIN_LENGTH}
              maxLength={PASSWORD_MAX_BYTES}
            />
            <p className="text-xs text-slate-600">
              Use at least {PASSWORD_MIN_LENGTH} characters and up to{" "}
              {PASSWORD_MAX_BYTES} bytes. Some characters use more than one
              byte. Never reuse a clinic password.
            </p>
            <AuthSubmitButton
              label="Create account"
              pendingLabel="Creating account..."
            />
          </form>
        ) : !enabled ? (
          <p className="text-sm text-slate-600">
            New clinic registration is not open yet.
          </p>
        ) : null}
      </div>
      {enabled && (
        <p className="text-center text-sm text-slate-600">
          <Link
            className="font-medium text-teal-800"
            href={resendMode ? "/register" : "/register?status=resend"}
          >
            {resendMode ? "Create an account" : "Resend verification email"}
          </Link>
        </p>
      )}
      <p className="text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link className="font-semibold text-teal-800" href="/login">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
