import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import {
  completeVerifiedCallback,
  getSafeAuthErrorMetadata,
} from "@/features/auth/lib/auth-login";
import { createSupabaseServerActionClient } from "@/lib/supabase/server";

const otpTypeSchema = z.enum([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const otpType = otpTypeSchema.safeParse(
    request.nextUrl.searchParams.get("type"),
  );
  const supabase = await createSupabaseServerActionClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error(
        "Email verification callback failed.",
        getSafeAuthErrorMetadata(error),
      );
      return NextResponse.redirect(
        new URL("/login?error=verification", request.url),
      );
    }
  } else if (tokenHash && otpType.success) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType.data,
    });
    if (error) {
      console.error(
        "Email verification callback failed.",
        getSafeAuthErrorMetadata(error),
      );
      return NextResponse.redirect(
        new URL("/login?error=verification", request.url),
      );
    }
  } else {
    return NextResponse.redirect(
      new URL("/login?error=verification", request.url),
    );
  }

  const result = await completeVerifiedCallback(
    () => supabase.auth.getUser(),
    async (user, email) => {
      const normalizedEmail = email.trim().toLowerCase();
      // Defer database modules until the verified callback runs.
      const [{ prisma }, { activatePendingClinicInvitations }] =
        await Promise.all([
          import("@/lib/db/prisma"),
          import("@/features/auth/lib/invitation-repository"),
        ]);
      await prisma.userProfile.upsert({
        where: { id: user.id },
        create: { id: user.id, email, normalizedEmail },
        update: { email, normalizedEmail },
      });
      await activatePendingClinicInvitations(user.id, normalizedEmail);
    },
    async () => (await supabase.auth.signOut({ scope: "local" })).error,
  );

  if (result.status === "failed") {
    console.error(
      "Verified authentication callback could not complete.",
      getSafeAuthErrorMetadata(result.persistenceError),
    );
    if (result.cleanupError) {
      console.error(
        "Authentication callback session cleanup failed.",
        getSafeAuthErrorMetadata(result.cleanupError),
      );
    }
    return NextResponse.redirect(
      new URL(`/login?error=${result.stage}`, request.url),
    );
  }

  return NextResponse.redirect(new URL("/", request.url));
}
