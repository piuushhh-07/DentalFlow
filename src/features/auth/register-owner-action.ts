"use server";

import { redirect } from "next/navigation";

import {
  registrationCallback,
  registrationSchema,
  verificationEmailSchema,
  verificationResendOutcome,
} from "@/features/auth/lib/owner-registration";
import { createSupabaseServerActionClient } from "@/lib/supabase/server";

export async function registerClinicOwner(formData: FormData) {
  const callback = registrationCallback(process.env);
  if (!callback) redirect("/register?status=unavailable");

  const parsed = registrationSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    confirmation: formData.get("confirmation"),
  });
  if (!parsed.success) redirect("/register?status=invalid");

  let outcome = "submitted";
  try {
    const supabase = await createSupabaseServerActionClient();
    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email.toLowerCase(),
      password: parsed.data.password,
      options: { emailRedirectTo: callback },
    });
    // Do not accept an immediate session when confirmation is expected.
    if (data.session) {
      const cleanup = await supabase.auth.signOut({ scope: "local" });
      if (cleanup.error) {
        console.error("Registration session cleanup failed.");
      }
      outcome = "unavailable";
    } else if (error && error.status === 429) {
      outcome = "rate-limited";
    }
    // Do not reveal whether an email already belongs to an account.
  } catch {
    outcome = "unavailable";
  }
  redirect(`/register?status=${outcome}`);
}

export async function resendOwnerVerification(formData: FormData) {
  const callback = registrationCallback(process.env);
  if (!callback) redirect("/register?status=unavailable");

  const email = verificationEmailSchema.safeParse(formData.get("email"));
  if (!email.success) redirect("/register?status=resend-invalid");

  let outcome: string;
  try {
    const supabase = await createSupabaseServerActionClient();
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.data,
      options: { emailRedirectTo: callback },
    });
    outcome = verificationResendOutcome(error);
  } catch {
    outcome = "unavailable";
  }
  redirect(`/register?status=${outcome}`);
}
