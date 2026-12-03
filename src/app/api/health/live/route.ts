import { NextResponse } from "next/server";

import { evaluateLiveness } from "@/lib/health/liveness";

export const dynamic = "force-dynamic";

export function GET() {
  const result = evaluateLiveness();

  return NextResponse.json(result.body, {
    status: result.status,
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
