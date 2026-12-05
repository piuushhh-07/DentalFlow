import { NextResponse } from "next/server";

import { evaluateReadiness } from "@/lib/health/readiness";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const result = await evaluateReadiness(async (markTransactionStarted) => {
    const { prisma } = await import("@/lib/db/prisma");
    return prisma.$transaction(
      (transaction) => {
        markTransactionStarted();
        return transaction.$queryRaw`SELECT 1`;
      },
      {
        maxWait: 3_000,
        timeout: 2_000,
      },
    );
  });

  return NextResponse.json(result.body, {
    status: result.status,
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
