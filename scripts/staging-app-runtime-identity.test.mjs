import assert from "node:assert/strict";
import test from "node:test";

import {
  inspectRuntimeIdentity,
  validateStagingRuntimeUrl,
} from "./staging-app-runtime-identity.mjs";

const runtime =
  "postgresql://runtime.zlloccntplmjtmqpntiy:fixture@aws-0-ap-south-1.pooler.supabase.com:6543/postgres";

test("only reviewed staging URL variants can reach the database", () => {
  assert.equal(
    validateStagingRuntimeUrl(runtime + "?pgbouncer=true&connection_limit=5"),
    runtime,
  );
  const direct =
    "postgresql://runtime:fixture@db.zlloccntplmjtmqpntiy.supabase.co:5432/postgres";
  assert.equal(validateStagingRuntimeUrl(direct), direct);
  for (const url of [
    undefined,
    runtime.replace("zlloccntplmjtmqpntiy", "paelfcdieccydwvtcyeq"),
    runtime.replace(".pooler.supabase.com", ".pooler.supabase.com.invalid"),
    runtime.replace(":6543/", ":9999/"),
    runtime + "?host=localhost",
    runtime + "?schema=private",
    runtime + "?sslmode=disable",
    runtime + "?schema=public&schema=public",
  ]) {
    assert.throws(
      () => validateStagingRuntimeUrl(url),
      /reviewed staging runtime connection/,
    );
  }
});

const flags = {
  same_role: true,
  postgres_role: false,
  can_login: true,
  superuser: false,
  bypass_rls: false,
  inherit: true,
  create_role: false,
  create_database: false,
  create_public: false,
  postgres_member: false,
  owns_public_relation: false,
};

test("runtime identity runs only a read-only catalog transaction", async () => {
  const queries = [];
  let ended = false;
  const client = {
    connect: async () => {},
    query: async (sql) => {
      queries.push(sql);
      return {
        rowCount: 1,
        rows: [{ ...flags, bypass_rls: true, private: "not logged" }],
      };
    },
    end: async () => {
      ended = true;
    },
  };
  const report = await inspectRuntimeIdentity(client);
  assert.equal(queries.length, 3);
  assert.equal(queries[0], "BEGIN READ ONLY");
  assert.match(queries[1].trim(), /^SELECT/);
  assert.equal(queries[2], "ROLLBACK");
  assert.equal(report.status, "privileged");
  assert.deepEqual(report.identity, { ...flags, bypass_rls: true });
  assert.equal(ended, true);
});

test("failed diagnostics never disclose connection details", async () => {
  let ended = false;
  await assert.rejects(
    inspectRuntimeIdentity({
      connect: async () => {
        throw new Error("fixture-sensitive-url");
      },
      end: async () => {
        ended = true;
      },
    }),
    { message: "Staging runtime identity could not be verified." },
  );
  assert.equal(ended, true);
  await assert.rejects(
    inspectRuntimeIdentity({
      connect: async () => {},
      query: async () => ({ rowCount: 1, rows: [{}] }),
      end: async () => {},
    }),
    /could not be verified/,
  );
});
