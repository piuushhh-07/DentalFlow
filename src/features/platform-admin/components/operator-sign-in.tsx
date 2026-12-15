"use client";

import { useActionState, useState, useTransition } from "react";
import Image from "next/image";
import { ShieldCheck } from "lucide-react";
import {
  enrollOperator,
  signInOperator,
  verifyOperator,
} from "../operator-actions";

const inputClass =
  "mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base font-normal text-slate-950 focus-visible:ring-2 focus-visible:ring-teal-700";
const buttonClass =
  "min-h-11 w-full rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:opacity-60";

export function OperatorSignIn({
  step,
  factors,
  logoutUnconfirmed,
}: Readonly<{
  step: "password" | "enroll" | "challenge";
  factors: string[];
  logoutUnconfirmed: boolean;
}>) {
  const [loginError, login, signingIn] = useActionState(signInOperator, "");
  const [verifyError, verify, verifying] = useActionState(verifyOperator, "");
  const [enrolling, start] = useTransition();
  const [enrollment, setEnrollment] =
    useState<Awaited<ReturnType<typeof enrollOperator>>>();
  const password = step === "password";
  const enroll = step === "enroll";
  return (
    <main className="grid min-h-svh place-items-center bg-slate-50 px-4 py-10 text-slate-900">
      <section
        aria-labelledby="operator-heading"
        className="w-full min-w-0 max-w-md rounded-3xl border border-slate-200 bg-white px-5 py-7 shadow-sm sm:p-8"
      >
        <p className="flex items-center gap-2 text-sm font-semibold text-teal-800">
          <ShieldCheck aria-hidden="true" className="size-6" /> DentalFlow
          operations
        </p>
        <h1
          id="operator-heading"
          className="mt-4 text-2xl font-semibold tracking-tight"
        >
          {password
            ? "Operator sign-in"
            : enroll
              ? "Set up your authenticator"
              : "Verify your sign-in"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          {password
            ? "Use your dedicated operator account. Clinic accounts cannot access this workspace."
            : enroll
              ? "Pair an authenticator app to secure this operator account."
              : "Enter the current six-digit code from your authenticator app."}
        </p>
        {logoutUnconfirmed && (
          <p role="alert" className="mt-3 text-sm text-amber-900">
            This browser signed out. Ask the administrator to verify session
            revocation.
          </p>
        )}
        {password ? (
          <form action={login} className="mt-6 space-y-4">
            <label className="block text-sm font-medium">
              Operator email
              <input
                className={inputClass}
                name="email"
                type="email"
                autoComplete="username"
                required
                maxLength={254}
              />
            </label>
            <label className="block text-sm font-medium">
              Password
              <input
                className={inputClass}
                name="password"
                type="password"
                autoComplete="current-password"
                required
                maxLength={256}
              />
            </label>
            {loginError && (
              <p role="alert" className="text-sm text-red-800">
                {loginError}
              </p>
            )}
            <button disabled={signingIn} className={buttonClass}>
              {signingIn ? "Signing in…" : "Continue"}
            </button>
          </form>
        ) : (
          <div className="mt-5 space-y-4">
            {enroll && !enrollment && (
              <>
                <button
                  type="button"
                  className={buttonClass}
                  disabled={enrolling}
                  onClick={() =>
                    start(async () => {
                      setEnrollment(await enrollOperator().catch(() => null));
                    })
                  }
                >
                  {enrolling ? "Preparing…" : "Set up authenticator"}
                </button>
                {enrollment === null && (
                  <p role="alert" className="text-sm text-red-800">
                    Unable to start setup. Sign in again or contact the
                    administrator.
                  </p>
                )}
              </>
            )}
            {enroll && enrollment && (
              <div className="rounded-xl border border-slate-200 p-4 text-sm">
                <p>
                  Scan this code in your authenticator. Keep the code and setup
                  key private.
                </p>
                <Image
                  unoptimized
                  className="mx-auto my-3"
                  src={enrollment.qr}
                  alt="Scan to pair your operator account"
                  width={176}
                  height={176}
                />
                <details>
                  <summary className="cursor-pointer font-medium text-teal-800">
                    Enter a setup key instead
                  </summary>
                  <code
                    className="mt-2 block break-all"
                    aria-label="Authenticator setup key"
                  >
                    {enrollment.key}
                  </code>
                </details>
              </div>
            )}
            {(!enroll || enrollment) && (
              <form action={verify} className="space-y-4">
                {factors.length > 1 ? (
                  <label className="block text-sm font-medium">
                    Authenticator
                    <select className={inputClass} name="factor">
                      {factors.map((id, i) => (
                        <option key={id} value={id}>
                          Authenticator {i + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <input
                    type="hidden"
                    name="factor"
                    value={enroll ? enrollment?.id : factors[0]}
                  />
                )}
                <label className="block text-sm font-medium">
                  Verification code
                  <input
                    name="code"
                    type="text"
                    className={inputClass + " font-mono tracking-widest"}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    pattern="[0-9]{6}"
                    required
                  />
                </label>
                {verifyError && (
                  <p role="alert" className="text-sm text-red-800">
                    {verifyError}
                  </p>
                )}
                <button className={buttonClass} disabled={verifying}>
                  {verifying ? "Verifying…" : "Verify and continue"}
                </button>
              </form>
            )}
          </div>
        )}
        <details className="mt-6 border-t border-slate-200 pt-4 text-sm leading-6">
          <summary className="cursor-pointer font-medium text-teal-800">
            Lost access to your authenticator?
          </summary>
          <p className="mt-2 text-slate-600">
            Contact the designated platform administrator through your verified
            support channel. Ask them to suspend operator access and revoke
            sessions before recovery. Never send a password, setup key or code.
          </p>
        </details>
      </section>
    </main>
  );
}
