"use server";

import { createClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";

import { verificationEmailSchema } from "@/features/auth/lib/owner-registration";
import {
  completePasswordRecovery,
  recoveryUrl,
  resetPasswordSchema,
} from "@/features/auth/lib/password-recovery";
import { getSupabasePublicEnvironment } from "@/lib/supabase/config";

function isolatedRecoveryClient() {
  const env = getSupabasePublicEnvironment();
  // No browser session, cookies, service-role key or persistent auth storage.
  return createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}

export async function requestPasswordRecovery(formData: FormData) {
  const callback = recoveryUrl(process.env);
  if (!callback) redirect("/forgot-password?status=unavailable");

  const email = verificationEmailSchema.safeParse(formData.get("email"));
  if (!email.success) redirect("/forgot-password?status=invalid");

  let status = "submitted";
  try {
    const supabase = isolatedRecoveryClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email.data, {
      redirectTo: callback,
    });
    if (error?.status === 429) status = "rate-limited";
  } catch {
    status = "unavailable";
  }
  redirect(`/forgot-password?status=${status}`);
}

export async function resetRecoveredPassword(formData: FormData) {
  if (!recoveryUrl(process.env)) {
    redirect("/forgot-password?status=unavailable");
  }

  const parsed = resetPasswordSchema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
    confirmation: formData.get("confirmation"),
  });
  if (!parsed.success) redirect("/forgot-password?status=invalid-link");

  let outcome = "invalid";
  try {
    const supabase = isolatedRecoveryClient();
    outcome = await completePasswordRecovery(
      {
        verify: async (token) => {
          const { data, error } = await supabase.auth.verifyOtp({
            token_hash: token,
            type: "recovery",
          });
          return Boolean(!error && data.session && data.user);
        },
        update: async (password) => {
          const { error } = await supabase.auth.updateUser({ password });
          return !error;
        },
        revoke: async () => {
          const { error } = await supabase.auth.signOut({ scope: "global" });
          return !error;
        },
      },
      parsed.data.token,
      parsed.data.password,
    );
  } catch {
    // A failed recovery never creates an application session.
  }
  if (outcome === "invalid") {
    redirect("/forgot-password?status=invalid-link");
  }
  redirect(`/login?reset=${outcome}`);
}
