import type { Session, User } from "@supabase/supabase-js";

import {
  isRecoveryCallbackExchange,
  type SignInCallback,
} from "./auth-callback-query";
import { completeVerifiedCallback } from "./auth-login";

type ExchangeResponse = {
  data: {
    session: Session | null;
    user: User | null;
    redirectType?: string | null;
  };
  error: unknown;
};

type CallbackOperations = {
  exchangeCode: (code: string) => Promise<ExchangeResponse>;
  verifyOtp: (
    tokenHash: string,
    type: Extract<SignInCallback, { kind: "otp" }>["type"],
  ) => Promise<ExchangeResponse>;
  verifyUser: () => Promise<{ data: { user: User | null }; error: unknown }>;
  persist: (user: User, email: string) => Promise<unknown>;
  clearSession: () => Promise<unknown>;
};

export async function completeSignInCallback(
  callback: SignInCallback,
  operations: CallbackOperations,
) {
  let sessionUserId: string | null = null;
  try {
    const { data, error } =
      callback.kind === "code"
        ? await operations.exchangeCode(callback.code)
        : await operations.verifyOtp(callback.tokenHash, callback.type);
    if (data.session) sessionUserId = data.session.user.id;
    if (error) throw error;
    if (
      isRecoveryCallbackExchange(data) ||
      !sessionUserId ||
      data.user?.id !== sessionUserId
    ) {
      throw new Error("Callback did not exchange a sign-in session.");
    }
  } catch (persistenceError) {
    // Only revoke the newly minted callback session. A failed exchange may
    // have received an existing valid session in the request cookies.
    let cleanupError: unknown = null;
    if (sessionUserId) {
      try {
        cleanupError = await operations.clearSession();
      } catch (error) {
        cleanupError = error;
      }
    }
    return {
      status: "failed",
      stage: "verification",
      persistenceError,
      cleanupError,
    } as const;
  }

  return completeVerifiedCallback(
    async () => {
      const verified = await operations.verifyUser();
      if (!verified.error && verified.data.user?.id !== sessionUserId) {
        return {
          data: { user: null },
          error: new Error("Callback session identity mismatch."),
        };
      }
      return verified;
    },
    operations.persist,
    operations.clearSession,
  );
}
