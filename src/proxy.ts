import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { shouldRedirectVerifiedAccountEntry } from "@/features/auth/lib/auth-entry";
import { isExpectedUnauthenticatedAuthError } from "@/features/auth/lib/auth-session";
import { isLocalDemoEnabled } from "@/features/demo/lib/demo-mode";
import { platformAdminIds } from "@/features/platform-admin/lib/authorization";
import {
  operatorCookie,
  operatorLogin,
} from "@/features/platform-admin/lib/operator-cookie";
import { getSupabasePublicEnvironment } from "@/lib/supabase/config";

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (
    pathname === "/product" ||
    pathname === "/product/features" ||
    pathname === "/product/pricing" ||
    pathname === "/product/demo" ||
    pathname === "/product/faq" ||
    pathname === "/product/contact" ||
    pathname === "/product/legal/privacy" ||
    pathname === "/product/legal/terms" ||
    pathname === "/product/legal/subscription" ||
    pathname === "/product/legal/refunds" ||
    pathname === "/product/legal/data-retention" ||
    pathname === "/api/public/sales-enquiry" ||
    pathname === "/staging/billing-walkthrough" ||
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml" ||
    pathname === "/manifest.webmanifest" ||
    /^\/app-icons\/dentalflow-(180|192|512)\.png$/.test(pathname)
  ) {
    return NextResponse.next();
  }
  const isDemoRoute = pathname === "/demo" || pathname.startsWith("/demo/");
  const isPublicBookingRoute =
    pathname === "/book" || pathname.startsWith("/book/");
  const isPatientPortalRoute =
    pathname === "/portal" || pathname.startsWith("/portal/");
  const isAuthCallbackRoute = pathname === "/auth/callback";
  const isWhatsAppReminderJob = pathname === "/api/cron/whatsapp-reminders";
  const isHealthCheck =
    pathname === "/api/health" || pathname === "/api/health/live";

  if (isDemoRoute) {
    if (
      isLocalDemoEnabled(
        process.env.NODE_ENV,
        process.env.NEXT_PUBLIC_DENTALFLOW_DEMO_MODE,
      )
    ) {
      return NextResponse.next();
    }
    return new NextResponse(null, { status: 404 });
  }

  // These routes implement their own access checks (or are intentionally
  // public), so avoid creating a Supabase client for them in proxy.
  if (
    isPublicBookingRoute ||
    isPatientPortalRoute ||
    isAuthCallbackRoute ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password" ||
    isWhatsAppReminderJob ||
    pathname === "/api/cron/billing-notification-scan" ||
    pathname === "/api/cron/billing-notification-delivery" ||
    pathname === "/api/webhooks/razorpay" ||
    isHealthCheck
  ) {
    return NextResponse.next();
  }

  const environment = getSupabasePublicEnvironment();
  const operator =
    pathname === "/platform-admin" || pathname.startsWith("/platform-admin/");
  const operatorEnabled = operator && platformAdminIds(process.env).length > 0;
  const login = operatorEnabled ? operatorLogin : "/login";
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    environment.NEXT_PUBLIC_SUPABASE_URL,
    environment.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookieOptions: operator ? operatorCookie : undefined,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }

          response = NextResponse.next({ request });

          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }

          // Preserve Supabase cache-control headers during token refresh so
          // authenticated responses cannot be cached and shared across users.
          for (const [name, value] of Object.entries(headers)) {
            response.headers.set(name, value);
          }
        },
      },
    },
  );

  let hasVerifiedSession = false;
  let error: unknown = null;

  try {
    // Verify the JWT for middleware redirect decisions. Protected pages,
    // route handlers, and server actions still call getUser() and enforce
    // clinic membership/role checks before accessing clinic data.
    const result = await supabase.auth.getClaims();
    hasVerifiedSession = Boolean(result.data?.claims);
    error = result.error;
  } catch (authError) {
    error = authError;
  }

  if (isExpectedUnauthenticatedAuthError(error)) {
    hasVerifiedSession = false;
    error = null;
  }

  if (operatorEnabled && pathname === operatorLogin) {
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
  const isLoginPage = pathname === "/login" || pathname === "/register";

  // Do not redirect a user away from sign-in based solely on stale or
  // anonymous claims. The protected loader may reject that identity and
  // otherwise send the user back here indefinitely.
  const redirectAccountEntry =
    isLoginPage && !error && hasVerifiedSession
      ? await shouldRedirectVerifiedAccountEntry(() => supabase.auth.getUser())
      : false;

  const destination = request.nextUrl.clone();
  destination.search = "";
  if (error && !isLoginPage) {
    destination.pathname = login;
    destination.searchParams.set("error", "verification");
  } else if (!hasVerifiedSession && !isLoginPage) {
    destination.pathname = login;
  } else if (redirectAccountEntry) {
    destination.pathname = "/";
  } else {
    return response;
  }

  const redirectResponse = NextResponse.redirect(destination);
  redirectResponse.headers.set("Cache-Control", "private, no-store");
  for (const cookie of response.cookies.getAll()) {
    redirectResponse.cookies.set(cookie);
  }
  return redirectResponse;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
