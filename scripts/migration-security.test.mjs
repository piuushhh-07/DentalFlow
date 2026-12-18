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
const stagingRuntimeWorkflow = readFileSync(
  new URL(
    "../.github/workflows/staging-runtime-role-check.yml",
    import.meta.url,
  ),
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

function insuranceAuthorizerBody() {
  const sql = normalizeSql(insuranceMigration);
  const start = sql.indexOf(
    "create or replace function private.can_access_insurance_storage_object",
  );
  const end = sql.indexOf("$$;", start);
  assert.ok(start >= 0, "Expected private insurance authorizer definition.");
  assert.ok(end > start, "Expected complete dollar-quoted function body.");
  return sql.slice(start, end);
}

test("insurance authorizer rejects malformed paths before database authorization", () => {
  const body = insuranceAuthorizerBody();

  assert.match(
    body,
    /array_length\(string_to_array\(object_name, '\/'\), 1\) <> 4/,
  );
  assert.match(body, /clinic_folder !~\* '\^\[0-9a-f\]\{8\}/);
  assert.match(body, /claim_folder !~\* '\^\[0-9a-f\]\{8\}/);
  assert.match(body, /document_folder !~\* '\^\[0-9a-f\]\{8\}/);
  assert.match(body, /split_part\(object_name, '\/'\, 4\)/);
  assert.match(body, /then return false; end if;/);
});

test("insurance authorizer enforces active, non-revoked clinic membership and tenant ownership", () => {
  const body = insuranceAuthorizerBody();

  assert.match(body, /from public\.clinic_memberships membership/);
  assert.match(body, /join public\.insurance_claims claim/);
  assert.match(body, /join public\.insurance_documents document/);
  assert.match(body, /claim\.clinicid = membership\.clinicid/);
  assert.match(body, /document\.clinicid = claim\.clinicid/);
  assert.match(body, /document\.claimid = claim\.id/);
  assert.match(body, /membership\.userid = auth\.uid\(\)/);
  assert.match(body, /membership\.clinicid = clinic_folder::uuid/);
  assert.match(body, /membership\.active = true/);
  assert.match(body, /membership\.revokedat is null/);
});

test("insurance authorizer separates read, upload, and delete authorization", () => {
  const body = insuranceAuthorizerBody();

  assert.match(body, /when 'read' then document\.storagepath = object_name/);
  assert.match(
    body,
    /when 'upload' then document\.status in \('required', 'rejected'\)/,
  );
  assert.match(
    body,
    /when 'upload'[\s\S]*from public\.insurance_document_storage_cleanup cleanup/,
  );
  assert.match(
    body,
    /when 'delete'[\s\S]*from public\.insurance_document_storage_cleanup cleanup/,
  );
  assert.match(body, /document\.storagepath is distinct from object_name/);
  assert.match(body, /else false end/);
});

test("staging runtime-role workflow is manually gated to the staging read-only check", () => {
  assert.match(stagingRuntimeWorkflow, /workflow_dispatch:/);
  assert.match(stagingRuntimeWorkflow, /confirm_read_only_check:/);
  assert.match(
    stagingRuntimeWorkflow,
    /inputs\.confirm_read_only_check == 'yes' && github\.ref == 'refs\/heads\/master'/,
  );
  assert.match(stagingRuntimeWorkflow, /environment:\s*staging/);
  assert.match(stagingRuntimeWorkflow, /permissions:\s*\n\s+contents:\s+read/);
});

test("staging runtime-role workflow pins the project and verifies TLS", () => {
  assert.match(
    stagingRuntimeWorkflow,
    /const expectedRef = "zlloccntplmjtmqpntiy"/,
  );
  assert.match(
    stagingRuntimeWorkflow,
    /url\.hostname === `db\.\$\{expectedRef\}\.supabase\.co`/,
  );
  assert.match(stagingRuntimeWorkflow, /url\.port !== "5432"/);
  assert.match(
    stagingRuntimeWorkflow,
    /ssl:\s*\{\s*ca:\s*caCertificate,\s*rejectUnauthorized:\s*true\s*\}/,
  );
  assert.match(
    stagingRuntimeWorkflow,
    /caCertificate\.startsWith\("-----BEGIN CERTIFICATE-----"\)/,
  );
  assert.match(
    stagingRuntimeWorkflow,
    /caCertificate\.endsWith\("-----END CERTIFICATE-----"\)/,
  );
});

test("staging runtime-role workflow uses read-only diagnostics and never prints secrets", () => {
  const queries = [
    ...stagingRuntimeWorkflow.matchAll(
      /client\.query\(("[^"]*"|`[\s\S]*?`)\)/g,
    ),
  ];
  assert.equal(queries.length, 4);
  assert.equal(queries[0][1], '"BEGIN READ ONLY"');
  assert.equal(queries[3][1], '"ROLLBACK"');
  const diagnostics = queries.slice(1, 3).map((match) => {
    assert.match(match[1], /^`[\s\S]*`$/);
    const query = match[1]
      .slice(1, -1)
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    const executable = query.replace(/'(?:''|[^'])*'/g, "''");
    assert.match(executable, /^select\b/);
    assert.equal(executable.split(";").filter((part) => part.trim()).length, 1);
    assert.doesNotMatch(
      executable,
      /\b(?:insert|update|delete|truncate|alter|drop|create|grant|revoke)\b/,
    );
    return query;
  });
  assert.match(diagnostics[0], /from pg_roles r/);
  assert.match(diagnostics[0], /where r\.rolname = current_user$/);
  assert.match(
    diagnostics[1],
    /has_table_privilege\(current_user, t\.table_name, p\.privilege\)/,
  );
  assert.match(diagnostics[1], /cross join \(values/);
  for (const privilege of [
    "select",
    "insert",
    "update",
    "delete",
    "truncate",
  ]) {
    assert.ok(diagnostics[1].includes(`('${privilege}')`));
  }
  assert.match(stagingRuntimeWorkflow, /privileges\.rowCount !== 15/);
  assert.match(
    stagingRuntimeWorkflow,
    /console\.log\(JSON\.stringify\(\{ identity: result\.rows\[0\], privileges: privileges\.rows \}/,
  );
  assert.doesNotMatch(
    stagingRuntimeWorkflow,
    /console\.log\([^\n]*(?:connectionString|caCertificate|SUPABASE_CA_CERT|STAGING_DATABASE_URL|url\.password)/,
  );
});

test("billing notification outbox is tenant-bound and denies API privileges", () => {
  const sql = normalizeSql(
    readFileSync(
      new URL(
        "../prisma/migrations/20261207140000_billing_notification_outbox/migration.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.match(
    sql,
    /foreign key \(subscriptionid, clinicid\) references public\.clinic_subscriptions \(id, clinicid\)/,
  );
  assert.match(
    sql,
    /foreign key \(recipientuserid, clinicid\) references public\.clinic_memberships \(userid, clinicid\)/,
  );
  assert.match(
    sql,
    /create unique index bnd_recipient_intent_key on public\.billing_notification_deliveries \(clinicid, recipientuserid, intentkey\)/,
  );
  assert.match(
    sql,
    /alter table public\.billing_notification_deliveries enable row level security;/,
  );
  assert.match(
    sql,
    /revoke all on table public\.billing_notification_deliveries from public, anon, authenticated, service_role;/,
  );
  assert.doesNotMatch(sql, /\bgrant\b/);
});

test("billing scan checkpoint is a private singleton", () => {
  const sql = normalizeSql(
    readFileSync(
      new URL(
        "../prisma/migrations/20261207220000_billing_notification_scan_checkpoint/migration.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.match(sql, /check \(id = 1\)/);
  assert.match(sql, /check \(clinicid is not null or membershipid is null\)/);
  assert.match(
    sql,
    /alter table public\.billing_notification_scan_checkpoint enable row level security;/,
  );
  assert.match(
    sql,
    /revoke all on table public\.billing_notification_scan_checkpoint from public, anon, authenticated, service_role;/,
  );
  assert.doesNotMatch(sql, /\bgrant\b/);
});

test("platform operator grants are inaccessible through the Data API", () => {
  const sql = normalizeSql(
    readFileSync(
      new URL(
        "../prisma/migrations/20261209110000_platform_operator_grants/migration.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.match(
    sql,
    /alter table public\.platform_operator_grants enable row level security;/,
  );
  assert.match(
    sql,
    /revoke all on table public\.platform_operator_grants from public, anon, authenticated, service_role;/,
  );
  assert.doesNotMatch(sql, /\bgrant\b/);
  assert.doesNotMatch(sql, /\bcreate policy\b/);
});

test("formatting fails before expensive validation and prints the fix", () => {
  const workflow = readFileSync(
    new URL("../.github/workflows/ci.yml", import.meta.url),
    "utf8",
  );
  const format = workflow.indexOf("Check formatting of changed files");
  const unit = workflow.indexOf("Run unit tests");
  assert.ok(format >= 0 && format < unit);
  assert.match(workflow, /if ! npx prettier --check/);
  assert.match(workflow, /npx prettier --write/);
  assert.match(workflow, /git --no-pager diff/);
  assert.match(workflow, /git --no-pager diff[^\n]*\n\s+exit 1/);
});

test("integration triggers cover migrations and all integration fixtures", () => {
  const workflow = readFileSync(
    new URL(
      "../.github/workflows/disposable-supabase-integration.yml",
      import.meta.url,
    ),
    "utf8",
  );
  for (const path of [
    "tests/integration/**",
    "prisma/schema.prisma",
    "prisma/migrations/**",
    ".github/workflows/disposable-supabase-integration.yml",
  ]) {
    assert.equal(workflow.split(`- "${path}"`).length - 1, 2);
  }
});

test("support tickets are bound to clinic membership and private", () => {
  const sql = normalizeSql(
    readFileSync(
      new URL(
        "../prisma/migrations/20261211010000_support_ticket_foundation/migration.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.match(
    sql,
    /foreign key \(requesteruserid, clinicid\) references public\.clinic_memberships \(userid, clinicid\)/,
  );
  assert.match(
    sql,
    /alter table public\.support_tickets enable row level security;/,
  );
  assert.match(
    sql,
    /revoke all on table public\.support_tickets from public, anon, authenticated, service_role;/,
  );
  assert.doesNotMatch(sql, /\bgrant\b/);
});

test("support queue migration adds a distinct role and access audit permission", () => {
  const sql = normalizeSql(
    readFileSync(
      new URL(
        "../prisma/migrations/20261211030000_platform_support_queue/migration.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.match(
    sql,
    /alter type public\.platformoperatorrole add value 'support_agent'/,
  );
  assert.match(sql, /'view_support_queue'/);
  assert.doesNotMatch(sql, /\bgrant\b/);
});

test("notification read receipts are private and membership-bound", () => {
  const sql = normalizeSql(
    readFileSync(
      new URL(
        "../prisma/migrations/20261211070000_notification_read_receipts/migration.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.match(
    sql,
    /foreign key \(userid, clinicid\) references public\.clinic_memberships \(userid, clinicid\)/,
  );
  assert.match(
    sql,
    /revoke all on table public\.notification_read_receipts from public, anon, authenticated, service_role;/,
  );
  assert.match(
    sql,
    /alter table public\.notification_read_receipts enable row level security;/,
  );
  assert.doesNotMatch(sql, /\bgrant\b/);
});

test("clinic access transitions retain a private, ordered audit history", () => {
  const sql = normalizeSql(
    readFileSync(
      new URL(
        "../prisma/migrations/20261215110000_clinic_access_transition_foundation/migration.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.match(
    sql,
    /foreign key \(clinicid\) references public\.clinics \(id\) on delete restrict/,
  );
  assert.match(sql, /unique \(clinicid, version\)/);
  assert.match(sql, /check \(version > 0\)/);
  assert.match(sql, /check \(fromsuspended <> tosuspended\)/);
  assert.match(
    sql,
    /alter table public\.clinic_access_transitions enable row level security;/,
  );
  assert.match(
    sql,
    /revoke all on table public\.clinic_access_transitions from public, anon, authenticated, service_role;/,
  );
  assert.doesNotMatch(sql, /\bgrant\b|\bcreate policy\b/);
});

test("clinic suspension migrations keep transitions append-only and deny Storage access", () => {
  const sql = normalizeSql(
    readFileSync(
      new URL(
        "../prisma/migrations/20261215120000_enforce_clinic_access_transitions/migration.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.match(sql, /permission in \([\s\S]*'manage_clinic_access'/);
  assert.match(
    sql,
    /create trigger clinic_access_transition_append_only before update or delete or truncate on public\.clinic_access_transitions/,
  );
  assert.match(
    sql,
    /raise exception 'clinic access transitions are append-only'/,
  );
  assert.match(
    sql,
    /from public\.clinic_access_transitions transition where transition\.clinicid = membership\.clinicid order by transition\.version desc limit 1/,
  );
  assert.match(
    sql,
    /coalesce\([\s\S]*transition\.tosuspended[\s\S]*\) = false/,
  );
  assert.match(
    sql,
    /grant execute on function private\.can_access_insurance_storage_object\(text, text\) to authenticated;/,
  );
  assert.doesNotMatch(
    sql,
    /grant all|grant select|grant insert|grant update|grant delete on table public\.clinic_access_transitions/,
  );
});

test("commercial controls are append-only, default-restricted, and audited", () => {
  const sql = normalizeSql(
    readFileSync(
      new URL(
        "../prisma/migrations/20261215130000_platform_commercial_controls/migration.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.match(sql, /'manage_feature_flags'/);
  assert.match(sql, /'view_platform_campaigns'/);
  assert.match(sql, /'manage_platform_campaigns'/);
  assert.match(sql, /platform_feature_flag_expiry check/);
  assert.match(sql, /platform_feature_flag_known_key check/);
  assert.match(sql, /platform_campaign_window check/);
  assert.match(
    sql,
    /create trigger platform_feature_flag_transition_append_only before update or delete or truncate/,
  );
  assert.match(
    sql,
    /create trigger platform_campaign_revision_append_only before update or delete or truncate/,
  );
  assert.match(
    sql,
    /alter table public\.platform_feature_flag_transitions enable row level security/,
  );
  assert.match(
    sql,
    /alter table public\.platform_campaign_revisions enable row level security/,
  );
  assert.match(
    sql,
    /revoke all on table public\.platform_feature_flag_transitions from public, anon, authenticated, service_role/,
  );
  assert.match(
    sql,
    /revoke all on table public\.platform_campaign_revisions from public, anon, authenticated, service_role/,
  );
  assert.doesNotMatch(sql, /\bgrant\b|\bcreate policy\b/);
  assert.doesNotMatch(
    sql,
    /clinic_subscriptions|billing_plan_versions|payment_records/,
  );
});

test("coupon drafts are private, non-redeemable and append-only", () => {
  const sql = normalizeSql(
    readFileSync(
      new URL(
        "../prisma/migrations/20261216180000_platform_coupon_drafts/migration.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.match(sql, /unique \(code, version\)/);
  assert.match(sql, /version = 1 and state = 'draft'/);
  assert.match(sql, /version = 2 and state = 'retired'/);
  assert.match(sql, /check \(percent between 1 and 50\)/);
  assert.match(
    sql,
    /alter table public\.platform_coupon_drafts enable row level security/,
  );
  assert.match(
    sql,
    /revoke all on table public\.platform_coupon_drafts from public, anon, authenticated, service_role/,
  );
  assert.match(
    sql,
    /create trigger platform_coupon_draft_append_only before update or delete or truncate/,
  );
  assert.doesNotMatch(sql, /\bgrant\b|\bcreate policy\b|clinic_subscriptions/);
});

test("coupon activation and support replies are private and append-only", () => {
  const couponSql = normalizeSql(
    readFileSync(
      new URL(
        "../prisma/migrations/20261216233000_platform_coupon_activation_redemption/migration.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.match(couponSql, /create table public\.platform_coupons/);
  assert.match(couponSql, /create table public\.platform_coupon_redemptions/);
  assert.match(couponSql, /revoke all on table public\.platform_coupons/);
  assert.match(
    couponSql,
    /revoke all on table public\.platform_coupon_redemptions/,
  );
  assert.match(couponSql, /create trigger platform_coupon_append_only/);
  assert.match(
    couponSql,
    /create trigger platform_coupon_redemption_append_only/,
  );
  assert.doesNotMatch(couponSql, /\bgrant\b|\bcreate policy\b/);

  const replySql = normalizeSql(
    readFileSync(
      new URL(
        "../prisma/migrations/20261216234000_audited_support_ticket_replies/migration.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.match(replySql, /create table public\.support_ticket_replies/);
  assert.match(replySql, /revoke all on table public\.support_ticket_replies/);
  assert.match(replySql, /create trigger support_ticket_reply_append_only/);
  assert.doesNotMatch(replySql, /\bgrant\b|\bcreate policy\b/);

  const followupSql = normalizeSql(
    readFileSync(
      new URL(
        "../prisma/migrations/20261216235500_commercial_security_followups/migration.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.match(
    followupSql,
    /drop trigger platform_coupon_redemption_append_only/,
  );
  assert.match(
    followupSql,
    /create trigger platform_coupon_redemption_terms_immutable/,
  );
  assert.match(
    followupSql,
    /revoke all on function private\.reject_coupon_redemption_terms_mutation/,
  );
  assert.match(followupSql, /unique \(id, clinicid\)/);
  assert.match(followupSql, /unique \(ticketid, idempotencykey\)/);
  assert.match(followupSql, /manual snapshot reconciliation/);
  assert.match(followupSql, /sender\/idempotency reconciliation/);
});

test("coupon redemption history prevents removal and terminal state changes", () => {
  const sql = normalizeSql(
    readFileSync(
      new URL(
        "../prisma/migrations/20261217120000_coupon_redemption_history_guard/migration.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.match(sql, /platform_coupon_redemption_timestamp_check/);
  assert.match(sql, /old.status <> 'reserved'/);
  assert.match(sql, /new.status not in \('redeemed', 'released'\)/);
  assert.match(sql, /coupon redemption must begin reserved/);
  assert.match(sql, /coupon redemption terms are immutable/);
  assert.match(
    sql,
    /create trigger platform_coupon_redemption_terms_immutable before insert or update/,
  );
  assert.match(
    sql,
    /create trigger platform_coupon_redemption_no_removal before delete or truncate/,
  );
  assert.match(
    sql,
    /revoke all on function private\.reject_coupon_redemption_terms_mutation/,
  );
  assert.doesNotMatch(sql, /\bgrant\b|\bcreate policy\b/);
});
