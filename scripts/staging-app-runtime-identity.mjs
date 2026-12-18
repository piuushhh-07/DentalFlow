import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const stagingRef = "zlloccntplmjtmqpntiy";
const allowedParameters = new Set([
  "sslmode",
  "schema",
  "connect_timeout",
  "pgbouncer",
  "connection_limit",
  "pool_timeout",
]);

export function validateStagingRuntimeUrl(value) {
  try {
    const url = new URL(value);
    const username = decodeURIComponent(url.username);
    const keys = [...url.searchParams.keys()];
    const direct = url.hostname === "db." + stagingRef + ".supabase.co";
    const pooler = /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname);
    const role = pooler ? username.split(".")[0] : username;
    if (
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      !/^[a-z_][a-z0-9_]{0,62}$/.test(role) ||
      !url.password ||
      !(direct || (pooler && username === role + "." + stagingRef)) ||
      !(url.port === "5432" || (pooler && url.port === "6543")) ||
      url.pathname !== "/postgres" ||
      url.hash ||
      new Set(keys).size !== keys.length ||
      keys.some((key) => !allowedParameters.has(key)) ||
      (url.searchParams.has("schema") &&
        url.searchParams.get("schema") !== "public") ||
      (url.searchParams.has("sslmode") &&
        !["require", "verify-ca", "verify-full"].includes(
          url.searchParams.get("sslmode"),
        ))
    ) {
      throw new Error();
    }
    for (const key of ["pgbouncer", "connection_limit", "pool_timeout"]) {
      url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    throw new Error("A reviewed staging runtime connection is required.");
  }
}

const flags = [
  "same_role",
  "postgres_role",
  "can_login",
  "superuser",
  "bypass_rls",
  "inherit",
  "create_role",
  "create_database",
  "create_public",
  "postgres_member",
  "owns_public_relation",
];

export async function inspectRuntimeIdentity(client) {
  try {
    await client.connect();
    await client.query("BEGIN READ ONLY");
    const result = await client.query(`
      SELECT
        current_user = session_user AS same_role,
        current_user = 'postgres' AS postgres_role,
        r.rolcanlogin AS can_login,
        r.rolsuper AS superuser,
        r.rolbypassrls AS bypass_rls,
        r.rolinherit AS inherit,
        r.rolcreaterole AS create_role,
        r.rolcreatedb AS create_database,
        has_schema_privilege(current_user, 'public', 'CREATE') AS create_public,
        pg_has_role(current_user, 'postgres', 'MEMBER') AS postgres_member,
        EXISTS (
          SELECT 1 FROM pg_catalog.pg_class c
          JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relowner = r.oid
        ) AS owns_public_relation
      FROM pg_catalog.pg_roles r WHERE r.rolname = current_user
    `);
    const row = result.rows?.[0];
    if (
      result.rowCount !== 1 ||
      !row ||
      flags.some((key) => typeof row[key] !== "boolean")
    ) {
      throw new Error();
    }
    await client.query("ROLLBACK");
    const identity = Object.fromEntries(flags.map((key) => [key, row[key]]));
    const privileged = [
      "postgres_role",
      "superuser",
      "bypass_rls",
      "create_role",
      "create_database",
      "create_public",
      "postgres_member",
      "owns_public_relation",
    ].some((key) => identity[key]);
    return {
      identity,
      status: privileged ? "privileged" : "review_required",
    };
  } catch {
    throw new Error("Staging runtime identity could not be verified.");
  } finally {
    await client.end().catch(() => {});
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const url = validateStagingRuntimeUrl(process.env.DATABASE_URL);
    const { Client } = await import("pg");
    const { createPostgresConnectionOptions } =
      await import("../src/lib/db/prisma-client.ts");
    const client = new Client({
      ...createPostgresConnectionOptions(url),
      connectionTimeoutMillis: 5000,
      query_timeout: 10000,
    });
    const result = await inspectRuntimeIdentity(client);
    console.log(JSON.stringify(result));
    console.log("Runtime URL diagnostic only; not tenant isolation proof.");
  } catch {
    console.error("Staging runtime identity diagnostic failed.");
    process.exitCode = 1;
  }
}
