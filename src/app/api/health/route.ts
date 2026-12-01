import { NextResponse } from "next/server";

import { evaluateReadiness } from "@/lib/health/readiness";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const { prisma } = await import("@/lib/db/prisma");
  const result = await evaluateReadiness(() => prisma.$queryRaw`SELECT 1`);

  return NextResponse.json(result.body, {
    status: result.status,
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
