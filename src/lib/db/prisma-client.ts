import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const DEFAULT_POOL_MAX = 5;
const DEFAULT_CONNECTION_TIMEOUT_MS = 5_000;
const DEFAULT_IDLE_TIMEOUT_MS = 10_000;
const SSL_QUERY_PARAMETERS = [
  "sslmode",
  "sslrootcert",
  "sslcert",
  "sslkey",
  "sslpassword",
];

export function createPostgresConnectionOptions(
  connectionString: string,
  caCertificate = process.env.SUPABASE_CA_CERT,
) {
  const url = new URL(connectionString);
  for (const parameter of SSL_QUERY_PARAMETERS) {
    url.searchParams.delete(parameter);
  }

  const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(
    url.hostname.toLowerCase(),
  );
  if (isLoopback) {
    return {
      connectionString: url.toString(),
      ssl: false as const,
    };
  }

  const ca = caCertificate?.replace(/\\n/g, "\n").trim();
  if (
    ca &&
    (!ca.startsWith("-----BEGIN CERTIFICATE-----") ||
      !ca.endsWith("-----END CERTIFICATE-----"))
  ) {
    throw new Error("SUPABASE_CA_CERT must contain a PEM-encoded certificate.");
  }

  return {
    connectionString: url.toString(),
    ssl: {
      ...(ca ? { ca } : {}),
      rejectUnauthorized: true as const,
    },
  };
}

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
    ...createPostgresConnectionOptions(url.toString()),
    max,
    connectionTimeoutMillis: DEFAULT_CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: DEFAULT_IDLE_TIMEOUT_MS,
    keepAlive: true,
  });
}

export function createPrismaClient(
  connectionString = process.env.DATABASE_URL,
) {
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to initialize Prisma.");
  }

  return new PrismaClient({
    adapter: new PrismaPg(createPostgresPool(connectionString)),
    log: [
      { emit: "event", level: "query" },
      { emit: "stdout", level: "warn" },
      { emit: "stdout", level: "error" },
    ],
  });
}
