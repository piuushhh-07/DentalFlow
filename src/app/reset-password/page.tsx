import Link from "next/link";

import { Button } from "@/components/ui/button";
import { resetRecoveredPassword } from "@/features/auth/password-recovery-actions";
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
    <main className="grid min-h-svh place-items-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-[440px] space-y-5 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="font-bold text-teal-800">DentalFlow</p>
        <h1 className="text-2xl font-semibold">Choose a new password</h1>
        {enabled && token.success ? (
          <form action={resetRecoveredPassword} className="space-y-4">
            <input type="hidden" name="token" value={token.data} />
            {[
              ["password", "New password"],
              ["confirmation", "Confirm new password"],
            ].map(([name, label]) => (
              <div key={name} className="space-y-2">
                <label htmlFor={name} className="block text-sm font-medium">
                  {label}
                </label>
                <input
                  id={name}
                  name={name}
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={72}
                  required
                  className="h-11 w-full rounded-md border border-input px-3"
                />
              </div>
            ))}
            <p className="text-xs text-slate-600">
              Use at least 12 characters. You will need to sign in again.
            </p>
            <Button type="submit" className="w-full">
              Reset password
            </Button>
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
    </main>
  );
}
