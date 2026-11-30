"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { createSupabaseServerActionClient } from "@/lib/supabase/server";

const signInSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(256),
});

function logUserProfilePersistenceFailure(error: unknown): void {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    console.error("Sign-in profile persistence failed", { code: error.code });
    return;
  }

  console.error("Sign-in profile persistence failed", {
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
}

export async function signIn(formData: FormData) {
  const result = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!result.success) {
    redirect("/login?error=invalid");
  }

  const supabase = await createSupabaseServerActionClient();
  let authResult;

  try {
    authResult = await supabase.auth.signInWithPassword(result.data);
  } catch (error) {
    const { classifySignInResult, getSafeAuthErrorMetadata } = await import(
      "@/features/auth/lib/auth-login"
    );
    const failure = classifySignInResult(null, error);
    console.error(
      "Supabase sign-in request failed",
      getSafeAuthErrorMetadata(error),
    );
    redirect(`/login?error=${failure}`);
  }

  const {
    classifySignInResult,
    getSafeAuthErrorMetadata,
    persistSignInProfile,
  } = await import("@/features/auth/lib/auth-login");
  const signInOutcome = classifySignInResult(
    authResult.data.user,
    authResult.error,
  );
  if (signInOutcome !== "success" || !authResult.data.user) {
    console.warn(
      "Supabase sign-in rejected",
      getSafeAuthErrorMetadata(authResult.error),
    );

    if (signInOutcome === "unavailable") {
      redirect("/login?error=unavailable");
    }

    redirect(
      `/login?error=${signInOutcome === "unconfirmed" ? "unconfirmed" : "credentials"}`,
    );
  }

  const user = authResult.data.user;
  const [{ prisma }, { activatePendingClinicInvitations }] = await Promise.all([
    import("@/lib/db/prisma"),
    import("@/features/auth/lib/invitation-repository"),
  ]);
  const profileResult = await persistSignInProfile(
    async () =>
      prisma.userProfile.upsert({
        where: { id: user.id },
        create: {
          id: user.id,
          email: user.email ?? null,
          normalizedEmail: user.email?.toLowerCase() ?? null,
        },
        update: {
          email: user.email ?? null,
          normalizedEmail: user.email?.toLowerCase() ?? null,
        },
      }),
    async () => (await supabase.auth.signOut()).error,
  );
  if (profileResult.status === "failed") {
    logUserProfilePersistenceFailure(profileResult.persistenceError);
    if (profileResult.cleanupError) {
      console.error("Sign-in session cleanup failed", {
        ...getSafeAuthErrorMetadata(profileResult.cleanupError),
      });
      throw new Error(
        "Sign-in could not complete because clinic profile storage failed and the Supabase session could not be cleared.",
      );
    }
    redirect("/login?error=database");
  }

  const normalizedEmail = user.email?.trim().toLowerCase();
  if (normalizedEmail) {
    try {
      await activatePendingClinicInvitations(user.id, normalizedEmail);
    } catch (error) {
      logUserProfilePersistenceFailure(error);
      throw new Error(
        "Your sign-in succeeded, but clinic invitation access could not be activated. Contact the clinic owner.",
        { cause: error },
      );
    }
  }

  redirect("/");
}
