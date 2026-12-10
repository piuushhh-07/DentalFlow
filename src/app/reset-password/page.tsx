import Link from "next/link";

import { AuthShell } from "@/features/auth/components/auth-shell";
import {
  AuthPasswordInput,
  AuthSubmitButton,
} from "@/features/auth/components/auth-form-controls";
import { resetRecoveredPassword } from "@/features/auth/password-recovery-actions";
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
} from "@/features/auth/lib/password-policy";
import {
  recoveryTokenSchema,
  recoveryUrl,
} from "@/features/auth/lib/password-recovery";

export const dynamic = "force-dynamic";
export const metadata = { referrer: "no-referrer" as const };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string }>;
}) {
  const params = await searchParams;
  const token = recoveryTokenSchema.safeParse(params.token_hash);
  const enabled =
    recoveryUrl(process.env) && params.type === "recovery" && token.success;

  return (
    <AuthShell
      title="Choose a new password"
      description="Set a new password before returning to your workspace."
    >
      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        {enabled && token.success ? (
          <form action={resetRecoveredPassword} className="space-y-4">
            <input type="hidden" name="token" value={token.data} />
            <AuthPasswordInput
              id="password"
              name="password"
              label="New password"
              autoComplete="new-password"
              minLength={PASSWORD_MIN_LENGTH}
              maxLength={PASSWORD_MAX_BYTES}
            />
            <AuthPasswordInput
              id="confirmation"
              name="confirmation"
              label="Confirm new password"
              autoComplete="new-password"
              minLength={PASSWORD_MIN_LENGTH}
              maxLength={PASSWORD_MAX_BYTES}
            />
            <p className="text-xs text-slate-600">
              Use at least {PASSWORD_MIN_LENGTH} characters and up to{" "}
              {PASSWORD_MAX_BYTES} bytes. Some characters use more than one
              byte. You will need to sign in again.
            </p>
            <AuthSubmitButton
              label="Reset password"
              pendingLabel="Resetting password..."
            />
          </form>
        ) : (
          <p className="text-sm text-slate-600">
            This recovery link is unavailable. Request a new link.
          </p>
        )}
        <Link
          href="/forgot-password"
          className="text-sm font-medium text-teal-800"
        >
          Request a new link
        </Link>
      </div>
    </AuthShell>
  );
}
