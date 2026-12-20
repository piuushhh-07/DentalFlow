"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { createSupabaseServerActionClient } from "@/lib/supabase/server";

const signInSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(256),
});

function getSafeDatabaseTarget() {
  try {
    const url = new URL(process.env.DATABASE_URL ?? "");
    const directProjectRef = url.hostname.match(
      /^db\.([a-z0-9]+)\.supabase\.co$/i,
    )?.[1];
    const poolerProjectRef = url.username.split(".").at(-1);
    return {
      databaseHost: url.hostname,
      supabaseProjectRef:
        directProjectRef ??
        (poolerProjectRef && /^[a-z0-9]{20}$/i.test(poolerProjectRef)
          ? poolerProjectRef
          : "unresolved"),
    };
  } catch {
    return { databaseHost: "unresolved", supabaseProjectRef: "unresolved" };
  }
}

async function getSafeProfileDatabaseSnapshot(
  prisma: (typeof import("@/lib/db/prisma"))["prisma"],
  userId: string,
  normalizedEmail: string | null,
) {
  try {
    const [snapshot] = await prisma.$queryRaw<
      Array<{
        databaseName: string;
        serverAddress: string | null;
        profileCount: bigint;
        normalizedEmailMatchCount: bigint;
        currentUserEmailMatchCount: bigint;
      }>
    >`
      SELECT
        current_database() AS "databaseName",
        inet_server_addr()::text AS "serverAddress",
        (SELECT count(*) FROM public.user_profiles) AS "profileCount",
        (SELECT count(*) FROM public.user_profiles WHERE "normalizedEmail" = ${normalizedEmail}) AS "normalizedEmailMatchCount",
        (SELECT count(*) FROM public.user_profiles WHERE "normalizedEmail" = ${normalizedEmail} AND id = CAST(${userId} AS uuid)) AS "currentUserEmailMatchCount"
    `;
    return {
      status: "available",
      databaseName: snapshot.databaseName,
      serverAddress: snapshot.serverAddress,
      profileCount: Number(snapshot.profileCount),
      normalizedEmailMatchCount: Number(snapshot.normalizedEmailMatchCount),
      currentUserEmailMatchCount: Number(snapshot.currentUserEmailMatchCount),
    };
  } catch {
    return { status: "unavailable" };
  }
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
    const { classifySignInResult, getSafeAuthErrorMetadata } =
      await import("@/features/auth/lib/auth-login");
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
    getSafeDatabaseErrorMetadata,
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

    // Even if a provider unexpectedly issues a session for an unverified
    // identity, never retain it or persist a profile from it.
    if (authResult.data.session) {
      try {
        const { error } = await supabase.auth.signOut({ scope: "local" });
        if (error) throw error;
      } catch (error) {
        console.error(
          "Rejected sign-in session cleanup failed",
          getSafeAuthErrorMetadata(error),
        );
      }
    }
    const failure = signInOutcome === "success" ? "unavailable" : signInOutcome;
    redirect(`/login?error=${failure}`);
  }

  const user = authResult.data.user;
  const normalizedEmail = user.email?.trim().toLowerCase() ?? null;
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
          normalizedEmail,
        },
        update: {
          email: user.email ?? null,
          normalizedEmail,
        },
      }),
    async () => (await supabase.auth.signOut()).error,
  );
  if (profileResult.status === "failed") {
    const databaseSnapshot = await getSafeProfileDatabaseSnapshot(
      prisma,
      user.id,
      normalizedEmail,
    );
    console.error("Sign-in profile upsert failed", {
      ...getSafeDatabaseErrorMetadata(profileResult.persistenceError),
    });
    console.error("Sign-in profile database context", {
      ...getSafeDatabaseTarget(),
      ...databaseSnapshot,
    });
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

  if (normalizedEmail && user.email_confirmed_at) {
    try {
      await activatePendingClinicInvitations(user.id, normalizedEmail);
    } catch (error) {
      console.error("Sign-in invitation activation failed", {
        ...getSafeDatabaseErrorMetadata(error),
      });
      throw new Error(
        "Your sign-in succeeded, but clinic invitation access could not be activated. Contact the clinic owner.",
      );
    }
  }

  redirect("/");
}
