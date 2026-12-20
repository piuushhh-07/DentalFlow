import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { createDeferredAuthCookies } from "@/features/auth/lib/deferred-auth-cookies";
import { getSupabasePublicEnvironment } from "@/lib/supabase/config";

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const environment = getSupabasePublicEnvironment();

  return createServerClient(
    environment.NEXT_PUBLIC_SUPABASE_URL,
    environment.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch (error) {
            console.warn("Unable to persist refreshed Supabase cookies", {
              errorName: error instanceof Error ? error.name : "UnknownError",
            });
          }
        },
      },
    },
  );
}

export async function createSupabaseServerActionClient() {
  const cookieStore = await cookies();
  const environment = getSupabasePublicEnvironment();

  return createServerClient(
    environment.NEXT_PUBLIC_SUPABASE_URL,
    environment.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        },
      },
    },
  );
}

// Auth callback cookies are published only after the caller admits the
// exchanged sign-in identity. Do not use this for ordinary server actions.
export async function createSupabaseDeferredCallbackClient() {
  const cookieStore = await cookies();
  const environment = getSupabasePublicEnvironment();
  const deferred = createDeferredAuthCookies(cookieStore.getAll());
  const supabase = createServerClient(
    environment.NEXT_PUBLIC_SUPABASE_URL,
    environment.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { cookies: { getAll: deferred.getAll, setAll: deferred.setAll } },
  );
  return { supabase, publish: deferred.publish };
}
