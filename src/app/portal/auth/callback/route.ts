import { NextResponse, type NextRequest } from "next/server";

import {
  completeVerifiedCallback,
  getSafeAuthErrorMetadata,
} from "@/features/auth/lib/auth-login";
import { createSupabaseServerActionClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const failureUrl = new URL("/portal?error=verification", request.url);
  if (!code) {
    return NextResponse.redirect(failureUrl);
  }

  const supabase = await createSupabaseServerActionClient();
  try {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      throw error;
    }
  } catch (error) {
    const metadata = getSafeAuthErrorMetadata(error);
    console.error("Patient portal callback exchange failed.", metadata);
    return NextResponse.redirect(failureUrl);
  }

  const result = await completeVerifiedCallback(
    () => supabase.auth.getUser(),
    async () => undefined,
    async () => (await supabase.auth.signOut({ scope: "local" })).error,
  );

  if (result.status === "failed") {
    const metadata = getSafeAuthErrorMetadata(result.persistenceError);
    console.error("Patient portal callback verification failed.", metadata);
    if (result.cleanupError) {
      const cleanup = getSafeAuthErrorMetadata(result.cleanupError);
      console.error("Patient portal callback session cleanup failed.", cleanup);
    }
    return NextResponse.redirect(failureUrl);
  }

  return NextResponse.redirect(new URL("/portal", request.url));
}
