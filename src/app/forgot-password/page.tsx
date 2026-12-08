import Link from "next/link";

import { Button } from "@/components/ui/button";
import { requestPasswordRecovery } from "@/features/auth/password-recovery-actions";
import { recoveryUrl } from "@/features/auth/lib/password-recovery";

export const dynamic = "force-dynamic";

const messages: Record<string, string> = {
  submitted:
    "If an account exists for this email, check your inbox for a reset link.",
  invalid: "Enter a valid email address.",
  "invalid-link": "The reset could not be completed. Request a fresh link.",
  "rate-limited": "Too many requests. Please try again later.",
  unavailable: "Password recovery is temporarily unavailable.",
};

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const message =
    status && Object.prototype.hasOwnProperty.call(messages, status)
      ? messages[status]
      : null;
  return (
    <main className="grid min-h-svh place-items-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-[440px] space-y-5 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="font-bold text-teal-800">DentalFlow</p>
        <h1 className="text-2xl font-semibold">Reset your password</h1>
        {message && (
          <p role="status" className="text-sm text-slate-600">
            {message}
          </p>
        )}
        {recoveryUrl(process.env) ? (
          <form action={requestPasswordRecovery} className="space-y-4">
            <label htmlFor="email" className="block text-sm font-medium">
              Account email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              className="h-11 w-full rounded-md border border-input px-3"
            />
            <Button type="submit" className="w-full">
              Send reset link
            </Button>
          </form>
        ) : (
          <p className="text-sm text-slate-600">
            Password recovery is not available yet.
          </p>
        )}
        <Link href="/login" className="text-sm font-medium text-teal-800">
          Back to sign in
        </Link>
      </div>
    </main>
  );
}
