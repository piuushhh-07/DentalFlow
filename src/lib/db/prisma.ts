import "server-only";

import { createHash } from "node:crypto";

import { createPrismaClient } from "@/lib/db/prisma-client";
import { isStagingBillingTarget } from "@/features/billing/lib/staging-webhook-target";

type PrismaClientWithQueryLogging = ReturnType<typeof createPrismaClient>;

const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClientWithQueryLogging;
};

const slowQueryThresholdMs = Number(
  process.env.DENTALFLOW_SLOW_QUERY_THRESHOLD_MS ?? 300,
);

function getPrismaClient(): PrismaClientWithQueryLogging {
  if (globalForPrisma.prisma) {
    return globalForPrisma.prisma;
  }

  if (
    process.env.VERCEL_ENV === "preview" &&
    !isStagingBillingTarget(process.env)
  ) {
    throw new Error("Preview requires isolated staging configuration.");
  }

  const client = createPrismaClient();
  globalForPrisma.prisma = client;

  if (process.env.NODE_ENV === "production") {
    client.$on("query", (event) => {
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

  return client;
}

// Keep imports safe during Next.js build-time route analysis. Prisma is
// initialized only when application code actually accesses the client.
export const prisma: PrismaClientWithQueryLogging = new Proxy(
  {} as PrismaClientWithQueryLogging,
  {
    get(target, property) {
      // Respect own properties installed by tests and runtime instrumentation.
      if (Reflect.has(target, property)) {
        return Reflect.get(target, property);
      }

      const client = getPrismaClient();
      const value = Reflect.get(client, property, client);
      return typeof value === "function" ? value.bind(client) : value;
    },
    set(_target, property, value) {
      const client = getPrismaClient();
      return Reflect.set(client, property, value, client);
    },
  },
);
