import { NextResponse, type NextRequest } from "next/server";

import {
  getWhatsAppCronExpectedSecret,
  matchesWhatsAppCronBearerToken,
} from "@/features/messages/lib/whatsapp-cron-auth";
import {
  getWhatsAppCloudApiConfig,
  WhatsAppConfigurationError,
} from "@/features/messages/lib/whatsapp-cloud-api";

async function handleWhatsAppReminderCron(
  request: NextRequest,
  expectedSecret: string,
) {
  // Authenticate before validating the rest of the integration config so
  // unauthenticated callers cannot distinguish configuration failures.
  if (
    !matchesWhatsAppCronBearerToken(
      request.headers.get("authorization"),
      expectedSecret,
    )
  ) {
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    getWhatsAppCloudApiConfig();
  } catch (error) {
    if (error instanceof WhatsAppConfigurationError) {
      console.error("WhatsApp reminder job is not configured.", {
        invalidSettings: error.missingOrInvalid,
      });
      return NextResponse.json(
        { error: "WhatsApp delivery is not configured." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    throw error;
  }

  try {
    // Import the Prisma-backed automation only when an authenticated cron
    // request executes. A static import initializes Prisma during Next.js'
    // build-time route analysis, when DATABASE_URL may intentionally be absent.
    const { sendDueWhatsAppAppointmentReminders } = await import(
      "@/features/messages/lib/whatsapp-automation"
    );
    const result = await sendDueWhatsAppAppointmentReminders();
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("WhatsApp reminder job failed.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "WhatsApp reminder job could not complete." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

// Vercel Cron sends GET requests and supplies CRON_SECRET as a bearer token.
export async function GET(request: NextRequest) {
  return handleWhatsAppReminderCron(
    request,
    getWhatsAppCronExpectedSecret("GET", {
      cronSecret: process.env.CRON_SECRET,
    }),
  );
}

// Keep the existing authenticated POST entry point for manual invocations.
export async function POST(request: NextRequest) {
  return handleWhatsAppReminderCron(
    request,
    getWhatsAppCronExpectedSecret("POST", {
      whatsappCronSecret: process.env.WHATSAPP_CRON_SECRET,
    }),
  );
}
