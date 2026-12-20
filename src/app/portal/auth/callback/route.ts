import { NextResponse, type NextRequest } from "next/server";

import { completeSignInCallback } from "@/features/auth/lib/auth-callback";
import { getSafeAuthErrorMetadata } from "@/features/auth/lib/auth-login";
import { parseSignInCallback } from "@/features/auth/lib/auth-callback-query";
import { createSupabaseDeferredCallbackClient } from "@/lib/supabase/server";

function redirectCallback(destination: URL) {
  const response = NextResponse.redirect(destination);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export async function GET(request: NextRequest) {
  const callback = parseSignInCallback(request.nextUrl.searchParams);
  const failureUrl = new URL("/portal?error=verification", request.url);
  if (callback?.kind !== "code") return redirectCallback(failureUrl);

  const { supabase, publish } = await createSupabaseDeferredCallbackClient();
  const result = await completeSignInCallback(callback, {
    exchangeCode: (code) => supabase.auth.exchangeCodeForSession(code),
    verifyOtp: (token_hash, type) =>
      supabase.auth.verifyOtp({ token_hash, type }),
    verifyUser: () => supabase.auth.getUser(),
    persist: async () => undefined,
    clearSession: async () =>
      (await supabase.auth.signOut({ scope: "local" })).error,
  });

  if (result.status === "failed") {
    console.error(
      "Patient portal callback could not complete.",
      getSafeAuthErrorMetadata(result.persistenceError),
    );
    if (result.cleanupError) {
      console.error(
        "Patient portal callback session cleanup failed.",
        getSafeAuthErrorMetadata(result.cleanupError),
      );
    }
    return redirectCallback(failureUrl);
  }

  const response = redirectCallback(new URL("/portal", request.url));
  publish(
    ({ name, value, options }) => response.cookies.set(name, value, options),
    (name, value) => response.headers.set(name, value),
  );
  return response;
}
