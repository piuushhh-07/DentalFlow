import "server-only";

import { createHash } from "node:crypto";

import { createPrismaClient } from "@/lib/db/prisma-client";

type PrismaClientWithQueryLogging = ReturnType<typeof createPrismaClient>;

const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClientWithQueryLogging;
};

const slowQueryThresholdMs = Number(
  process.env.DENTALFLOW_SLOW_QUERY_THRESHOLD_MS ?? 300,
);

export const prisma: PrismaClientWithQueryLogging =
  globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV === "production") {
  prisma.$on("query", (event) => {
    if (
      !Number.isFinite(slowQueryThresholdMs) ||
      event.duration < slowQueryThresholdMs
    ) {
      return;
    }

    console.warn(
      "[slow-query]",
      JSON.stringify({
        durationMs: event.duration,
        queryHash: createHash("sha256")
          .update(event.query)
          .digest("hex")
          .slice(0, 12),
        target: event.target,
      }),
    );
  });
}

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
