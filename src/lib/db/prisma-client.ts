import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const DEFAULT_POOL_MAX = 5;
const DEFAULT_CONNECTION_TIMEOUT_MS = 5_000;
const DEFAULT_IDLE_TIMEOUT_MS = 10_000;

function createPostgresPool(connectionString: string): Pool {
  const url = new URL(connectionString);
  const requestedMax = Number(url.searchParams.get("connection_limit"));
  const max =
    Number.isSafeInteger(requestedMax) && requestedMax > 0
      ? requestedMax
      : DEFAULT_POOL_MAX;

  // These options belong to Prisma's former query engine, not node-postgres.
  // The adapter uses unnamed parameterized statements, so Supavisor's
  // transaction pooler does not need Prisma's pgbouncer compatibility flag.
  url.searchParams.delete("pgbouncer");
  url.searchParams.delete("connection_limit");
  url.searchParams.delete("pool_timeout");

  return new Pool({
    connectionString: url.toString(),
    max,
    connectionTimeoutMillis: DEFAULT_CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: DEFAULT_IDLE_TIMEOUT_MS,
    keepAlive: true,
    ssl: { rejectUnauthorized: true },
  });
}

export function createPrismaClient(
  connectionString = process.env.DATABASE_URL,
) {
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to initialize Prisma.");
  }

  return new PrismaClient<
    Prisma.PrismaClientOptions,
    "query" | "warn" | "error"
  >({
    adapter: new PrismaPg(createPostgresPool(connectionString)),
    log: [
      { emit: "event", level: "query" },
      { emit: "stdout", level: "warn" },
      { emit: "stdout", level: "error" },
    ],
  });
}
