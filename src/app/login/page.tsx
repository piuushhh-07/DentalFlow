import Link from "next/link";
import { AuthShell } from "@/features/auth/components/auth-shell";

import { SignInForm } from "@/features/auth/components/sign-in-form";

type LoginPageProps = Readonly<{
  searchParams: Promise<{
    error?: string;
    reset?: string;
  }>;
}>;

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const resolvedSearchParams = await searchParams;
  return (
    <AuthShell
      title="Welcome back"
      description="Sign in to continue to your clinic workspace."
    >
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        {resolvedSearchParams.reset === "reset" && (
          <p role="status" className="mb-4 text-sm text-teal-800">
            Password updated. Sign in with your new password.
          </p>
        )}
        {resolvedSearchParams.reset === "reset-review" && (
          <p role="alert" className="mb-4 text-sm text-amber-800">
            Password updated, but session revocation could not be confirmed.
            Contact support if needed.
          </p>
        )}
        <SignInForm error={resolvedSearchParams.error} />
        <Link
          href="/forgot-password"
          className="mt-4 block text-center text-sm font-medium text-teal-800"
        >
          Forgot password?
        </Link>
      </div>
      <p className="mt-4 text-center text-sm text-slate-600">
        New clinic?{" "}
        <Link className="font-medium text-teal-800" href="/register">
          Create an account
        </Link>
      </p>
      <p className="mt-2 text-center text-sm text-slate-600">
        <Link
          className="font-medium text-teal-800"
          href="/register?status=resend"
        >
          Resend verification email
        </Link>
      </p>
      <p className="mt-3 text-center text-sm text-slate-600">
        <Link className="font-medium text-teal-800" href="/product">
          Explore DentalFlow
        </Link>
      </p>
      <p className="mt-5 text-center text-xs leading-5 text-slate-500">
        Clinic access is granted only after your clinic membership is verified.
      </p>
      <p className="mt-3 text-center text-sm text-slate-600">
        Patient?{" "}
        <Link className="font-medium text-teal-800 underline" href="/portal">
          Open the patient portal
        </Link>
      </p>
    </AuthShell>
  );
}
