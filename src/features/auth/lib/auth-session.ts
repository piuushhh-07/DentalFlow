import {
  AuthApiError,
  isAuthSessionMissingError,
  type User,
} from "@supabase/supabase-js";

import {
  confirmedEmailIdentity,
  getSafeAuthErrorMetadata,
} from "@/features/auth/lib/auth-login";

const unauthenticatedSessionCodes = new Set([
  "bad_jwt",
  "refresh_token_already_used",
  "refresh_token_not_found",
  "session_expired",
  "session_not_found",
]);

export function isExpectedUnauthenticatedAuthError(error: unknown): boolean {
  if (isAuthSessionMissingError(error)) {
    return true;
  }

  return (
    error instanceof AuthApiError &&
    unauthenticatedSessionCodes.has(error.code ?? "")
  );
}

export function resolveAuthenticatedUser(
  user: User | null,
  error: unknown,
): User | null {
  if (error) {
    if (isExpectedUnauthenticatedAuthError(error)) {
      return null;
    }

    console.error(
      "Session verification failed",
      getSafeAuthErrorMetadata(error),
    );
    throw new Error("Unable to verify the Supabase session.");
  }

  return confirmedEmailIdentity(user) ? user : null;
}

export async function endAuthSession(
  signOut: () => Promise<{ error: unknown }>,
): Promise<void> {
  try {
    const { error } = await signOut();
    if (error !== null) {
      throw error;
    }
  } catch (error) {
    const metadata = getSafeAuthErrorMetadata(error);
    console.error("Session termination failed", metadata);
    throw new Error("Unable to end the Supabase session.");
  }
}
