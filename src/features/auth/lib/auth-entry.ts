import type { User } from "@supabase/supabase-js";

import { confirmedEmailIdentity, getSafeAuthErrorMetadata } from "./auth-login";

// Verified JWTs are useful for routing protected requests but do not prove that
// a user is eligible for the private application. Recheck the account before
// automatically redirecting away from sign-in or registration.
export async function shouldRedirectVerifiedAccountEntry(
  verify: () => Promise<{ data: { user: User | null }; error: unknown }>,
): Promise<boolean> {
  try {
    const { data, error } = await verify();
    return !error && confirmedEmailIdentity(data.user);
  } catch (error) {
    console.warn(
      "Account entry verification failed",
      getSafeAuthErrorMetadata(error),
    );
    return false;
  }
}
