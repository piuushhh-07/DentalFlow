import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const billingMigration = readFileSync(
  new URL(
    "../prisma/migrations/20261125203000_revoke_billing_data_api_grants/migration.sql",
    import.meta.url,
  ),
  "utf8",
);
const insuranceMigration = readFileSync(
  new URL(
    "../prisma/migrations/20261130100000_move_insurance_storage_authorizer_private/migration.sql",
    import.meta.url,
  ),
  "utf8",
);
const supabaseConfig = readFileSync(
  new URL("../supabase/config.toml", import.meta.url),
  "utf8",
);

function stripSqlComments(sql) {
  return sql.replace(/--.*$/gm, "");
}

function normalizeSql(sql) {
  return stripSqlComments(sql)
    .replace(/"([a-z_][\w]*)"/gi, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function sortedList(value) {
  return value
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .sort();
}

test("billing migration revokes only API roles on the three billing tables", () => {
  const sql = normalizeSql(billingMigration);
  const statements = sql.split(";").filter(Boolean);

  assert.equal(statements.length, 1);
  const revoke = sql.match(
    /^revoke all privileges on table ([\s\S]+?) from ([\s\S]+);$/,
  );
  assert.ok(revoke, "Expected one REVOKE ALL PRIVILEGES statement.");
  assert.deepEqual(sortedList(revoke[1]), [
    "public.billing_payments",
    "public.billing_plan_versions",
    "public.clinic_subscriptions",
  ]);
  assert.deepEqual(sortedList(revoke[2]), [
    "anon",
    "authenticated",
    "service_role",
  ]);
  assert.doesNotMatch(sql, /\bgrant\b/);
});

test("insurance migration defines and secures only the private authorizer", () => {
  const sql = normalizeSql(insuranceMigration);
  const functionDefinitions = [
    ...sql.matchAll(
      /\bcreate\s+(?:or\s+replace\s+)?function\s+([a-z_][\w]*)\.([a-z_][\w]*)\s*\([\s\S]*?\bas\s+\$\$/g,
    ),
  ];

  assert.equal(functionDefinitions.length, 1);
  assert.deepEqual(functionDefinitions[0].slice(1, 3), [
    "private",
    "can_access_insurance_storage_object",
  ]);
  const definition = functionDefinitions[0][0];
  assert.match(definition, /\bsecurity\s+definer\b/);
  assert.match(definition, /\bset\s+search_path\s*=\s*''/);
  assert.match(
    sql,
    /\bdrop\s+function\s+public\.can_access_insurance_storage_object\s*\(\s*text\s*,\s*text\s*\)\s*;/,
  );
  assert.doesNotMatch(
    sql,
    /\bcreate\s+(?:or\s+replace\s+)?function\s+public\.can_access_insurance_storage_object\b/,
  );

  const privilegeStatements = [...sql.matchAll(/\b(?:revoke|grant)\b[^;]*;/g)]
    .map((match) => match[0])
    .sort();
  assert.deepEqual(
    privilegeStatements,
    [
      "grant usage on schema private to authenticated;",
      "grant execute on function private.can_access_insurance_storage_object(text, text) to authenticated;",
      "revoke all on function private.can_access_insurance_storage_object(text, text) from public, anon, service_role;",
      "revoke all on schema private from public, anon, service_role;",
    ].sort(),
  );
});

test("insurance migration updates each Storage policy to use the private helper", () => {
  const sql = normalizeSql(insuranceMigration);
  const policyStatements = [
    ...sql.matchAll(
      /\balter\s+policy\s+([a-z_][\w]*)\s+on\s+storage\.objects\b([\s\S]*?);/g,
    ),
  ];
  const policies = new Map(
    policyStatements.map(([, name, body]) => [name, body]),
  );

  assert.equal(policyStatements.length, 3);
  assert.deepEqual([...policies.keys()].sort(), [
    "insurance_documents_private_cleanup",
    "insurance_documents_private_read",
    "insurance_documents_private_upload",
  ]);
  assert.match(
    policies.get("insurance_documents_private_read"),
    /\busing\s*\([\s\S]*private\.can_access_insurance_storage_object\s*\(\s*name\s*,\s*'read'\s*\)/,
  );
  assert.match(
    policies.get("insurance_documents_private_upload"),
    /\bwith\s+check\s*\([\s\S]*private\.can_access_insurance_storage_object\s*\(\s*name\s*,\s*'upload'\s*\)/,
  );
  assert.match(
    policies.get("insurance_documents_private_cleanup"),
    /\busing\s*\([\s\S]*private\.can_access_insurance_storage_object\s*\(\s*name\s*,\s*'delete'\s*\)/,
  );
});

test("local Supabase Data API config excludes private (remote settings are not verified)", () => {
  const schemasSetting = supabaseConfig.match(
    /^\s*schemas\s*=\s*\[([^\]]*)\]/m,
  );
  assert.ok(schemasSetting, "Expected an explicit [api].schemas setting.");

  const exposedSchemas = [...schemasSetting[1].matchAll(/"([^"]+)"/g)].map(
    ([, schema]) => schema.toLowerCase(),
  );
  assert.ok(exposedSchemas.includes("public"));
  assert.ok(!exposedSchemas.includes("private"));
});
