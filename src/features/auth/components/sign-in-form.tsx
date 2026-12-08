import { signIn } from "@/features/auth/sign-in-action";
import {
  AuthPasswordInput,
  AuthSubmitButton,
} from "@/features/auth/components/auth-form-controls";

type SignInFormProps = Readonly<{
  error?: string;
}>;

export function SignInForm({ error }: SignInFormProps) {
  const errorMessage =
    error === "rate-limited"
      ? "Too many sign-in attempts. Please try again later."
      : error === "credentials"
        ? "We could not sign you in with those details."
        : error === "unconfirmed"
          ? "Confirm your email address using the link in your inbox."
          : error === "invalid"
            ? "Enter a valid email address and password."
            : error === "verification"
              ? "Verification failed or expired. Sign in or request a new link."
              : error === "unavailable"
                ? "Sign-in is temporarily unavailable. Please try again."
                : error === "database"
                  ? "We couldn't complete sign-in because clinic profile storage is unavailable. Please try again later."
                  : null;

  return (
    <form action={signIn} className="space-y-5">
      {errorMessage && (
        <p
          aria-live="polite"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          role="alert"
        >
          {errorMessage}
        </p>
      )}
      <div className="space-y-2">
        <label className="text-sm font-medium text-slate-700" htmlFor="email">
          Email address
        </label>
        <input
          autoComplete="email"
          className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring"
          id="email"
          maxLength={254}
          name="email"
          required
          type="email"
        />
      </div>
      <AuthPasswordInput
        id="password"
        name="password"
        label="Password"
        autoComplete="current-password"
        maxLength={256}
      />
      <AuthSubmitButton label="Sign in" pendingLabel="Signing in..." />
    </form>
  );
}
