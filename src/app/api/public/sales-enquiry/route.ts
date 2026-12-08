import { NextResponse } from "next/server";

import {
  readRequestBodyWithLimit,
  RequestBodyTooLargeError,
} from "@/features/billing/lib/request-body-limit";
import {
  deliverSalesEnquiry,
  salesEnquiryConfig,
  salesEnquirySchema,
} from "@/features/marketing/lib/sales-enquiry";

export const runtime = "nodejs";

function reply(status: number, result: string) {
  return NextResponse.json(
    { result },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const config = salesEnquiryConfig(process.env);
  if (!config) return reply(503, "unavailable");
  if (request.headers.get("origin") !== config.site.origin) {
    return reply(403, "invalid");
  }
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  ) {
    return reply(415, "invalid");
  }
  if (Number(request.headers.get("content-length")) > 4096) {
    return reply(413, "invalid");
  }
  let body: unknown;
  try {
    const bytes = await readRequestBodyWithLimit(request.body, 4096);
    body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch (error) {
    return reply(
      error instanceof RequestBodyTooLargeError ? 413 : 400,
      "invalid",
    );
  }
  const parsed = salesEnquirySchema.safeParse(body);
  if (!parsed.success) return reply(400, "invalid");
  const result = await deliverSalesEnquiry(config, parsed.data);
  if (result === "accepted") return reply(202, result);
  if (result === "limited") return reply(429, result);
  return reply(503, result);
}
