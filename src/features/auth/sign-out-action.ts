"use server";

import { redirect } from "next/navigation";

import { endAuthSession } from "@/features/auth/lib/auth-session";
import { createSupabaseServerActionClient } from "@/lib/supabase/server";

export async function signOut() {
  const supabase = await createSupabaseServerActionClient();
  await endAuthSession(() => supabase.auth.signOut());

  redirect("/login");
}
