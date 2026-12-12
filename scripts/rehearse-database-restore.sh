#!/usr/bin/env bash
set -euo pipefail

# All database commands run over a Unix socket inside this new container.
# No host ports, credentials, bind mounts or existing databases are used.
container=$(docker run --detach --network none --env POSTGRES_PASSWORD=synthetic postgres:17)
trap 'docker rm -f "$container" >/dev/null' EXIT
for attempt in {1..60}; do
  # The entrypoint uses a temporary socket server before starting the final server.
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null
docker exec "$container" createdb -U postgres source_clinic
docker exec "$container" createdb -U postgres restored_clinic
docker exec "$container" createdb -U postgres conflicting_clinic
psql_in() {
  docker exec -i "$container" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$1" "${@:2}"
}

./node_modules/.bin/prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script | psql_in source_clinic
psql_in source_clinic <<'SQL'
BEGIN;
INSERT INTO clinics (id, name, "publicBookingSlug", "updatedAt")
VALUES ('10000000-0000-4000-8000-000000000001', 'Rehearsal A', 'rehearsal-a', now()),
       ('10000000-0000-4000-8000-000000000002', 'Rehearsal B', 'rehearsal-b', now());
INSERT INTO user_profiles (id, "updatedAt") SELECT gen_random_uuid(), now() FROM clinics;
INSERT INTO clinic_memberships (id, "clinicId", "userId", role, "updatedAt")
SELECT gen_random_uuid(), c.id, u.id, 'OWNER', now()
FROM (SELECT id, row_number() OVER (ORDER BY id) AS n FROM clinics) c
JOIN (SELECT id, row_number() OVER (ORDER BY id) AS n FROM user_profiles) u USING (n);
INSERT INTO patients (id, "clinicId", "fullName", "phoneNumber", "normalizedPhone", "updatedAt")
SELECT gen_random_uuid(), id, name || ' synthetic patient', '9990000000', '9990000000', now() FROM clinics;
INSERT INTO billing_trial_claims ("ownerId", "clinicId") SELECT "userId", "clinicId" FROM clinic_memberships;
-- Representative synthetic clinical, commercial and insurance records for both tenants.
INSERT INTO appointments (id, "clinicId", "patientId", "scheduledAt", "durationMinutes",
                          "dentistName", "chairLabel", type, "updatedAt")
SELECT gen_random_uuid(), "clinicId", id, now(), 30,
       'Synthetic dentist', 'Chair A', 'Synthetic checkup', now() FROM patients;
INSERT INTO treatment_plans (id, "clinicId", "patientId", name, type, "estimatedAmount", "updatedAt")
SELECT gen_random_uuid(), "clinicId", id, 'Synthetic scaling', 'SCALING', 1250.50, now() FROM patients;
INSERT INTO billing_plan_versions (id, code, version, "displayName", "amountMinor", interval,
                                   "totalBillingCycles", entitlements, "updatedAt")
VALUES ('20000000-0000-4000-8000-000000000001', 'RESTORE_FIXTURE', 1,
        'Synthetic plan', 49900, 'MONTH', 12, '{}'::jsonb, now());
INSERT INTO clinic_subscriptions (id, "clinicId", "planVersionId", status,
                                  "providerSubscriptionId", "currentPeriodStart", "currentPeriodEnd", "updatedAt")
SELECT gen_random_uuid(), id, '20000000-0000-4000-8000-000000000001',
       'ACTIVE', 'sub_synthetic_' || id::text, now(), now() + interval '1 month', now()
FROM clinics;
INSERT INTO billing_payments (id, "clinicId", "subscriptionId", "providerPaymentId", "amountMinor",
                              currency, status, "paidAt")
SELECT gen_random_uuid(), "clinicId", id, 'pay_synthetic_' || id::text,
       49900, 'INR', 'SUCCEEDED', now() FROM clinic_subscriptions;
INSERT INTO insurance_providers (id, "clinicId", name, kind, "updatedAt")
SELECT gen_random_uuid(), id, 'Synthetic insurer', 'INSURER', now() FROM clinics;
INSERT INTO insurance_policies (id, "clinicId", "patientId", "providerId",
                                "policyNumber", "validFrom", "validUntil", "coverageLimit", "updatedAt")
SELECT gen_random_uuid(), p."clinicId", p.id, i.id, 'SYNTHETIC-' || p.id::text,
       current_date, current_date + 365, 10000.25, now()
FROM patients p JOIN insurance_providers i ON i."clinicId" = p."clinicId";
-- Synthetic roles and policy: test whether the archive preserves access controls,
-- not whether the hosted Supabase policies are configured correctly.
CREATE ROLE rehearsal_api NOLOGIN;
CREATE ROLE rehearsal_ungranted NOLOGIN;
ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON patients TO rehearsal_api;
CREATE POLICY rehearsal_clinic_read ON patients FOR SELECT TO rehearsal_api
  USING ("clinicId" = '10000000-0000-4000-8000-000000000001'::uuid);
COMMIT;
SQL

snapshot() {
  psql_in "$1" -Atc '
    SELECT jsonb_build_array(to_jsonb(c), to_jsonb(p), to_jsonb(m), to_jsonb(t),
                             to_jsonb(a), to_jsonb(tp), to_jsonb(s), to_jsonb(v),
                             to_jsonb(b), to_jsonb(i), to_jsonb(ip))::text
    FROM clinics c
    JOIN patients p ON p."clinicId" = c.id
    JOIN clinic_memberships m ON m."clinicId" = c.id
    JOIN billing_trial_claims t ON t."clinicId" = c.id AND t."ownerId" = m."userId"
    JOIN appointments a ON a."clinicId" = c.id AND a."patientId" = p.id
    JOIN treatment_plans tp ON tp."clinicId" = c.id AND tp."patientId" = p.id
    JOIN clinic_subscriptions s ON s."clinicId" = c.id
    JOIN billing_plan_versions v ON v.id = s."planVersionId"
    JOIN billing_payments b ON b."clinicId" = c.id AND b."subscriptionId" = s.id
    JOIN insurance_policies ip ON ip."clinicId" = c.id AND ip."patientId" = p.id
    JOIN insurance_providers i ON i."clinicId" = c.id AND i.id = ip."providerId"
    ORDER BY c.id'
}
catalog_snapshot() {
  psql_in "$1" -At <<'SQL'
SELECT jsonb_build_array('column', tbl.relname, a.attname, a.attnum,
                         format_type(a.atttypid, a.atttypmod), a.attnotnull,
                         a.attidentity, a.attgenerated,
                         pg_get_expr(def.adbin, def.adrelid))::text
FROM pg_attribute a
JOIN pg_class tbl ON tbl.oid = a.attrelid
JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
LEFT JOIN pg_attrdef def ON def.adrelid = a.attrelid AND def.adnum = a.attnum
WHERE ns.nspname = 'public' AND tbl.relkind IN ('r', 'p')
  AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY tbl.relname, a.attnum;

SELECT jsonb_build_array('enum', typ.typname, e.enumlabel)::text
FROM pg_enum e
JOIN pg_type typ ON typ.oid = e.enumtypid
JOIN pg_namespace ns ON ns.oid = typ.typnamespace
WHERE ns.nspname = 'public'
ORDER BY typ.typname, e.enumsortorder;

SELECT jsonb_build_array('constraint', tbl.relname, con.conname,
                         con.contype, pg_get_constraintdef(con.oid),
                         con.convalidated, con.condeferrable, con.condeferred)::text
FROM pg_constraint con
JOIN pg_class tbl ON tbl.oid = con.conrelid
JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
WHERE ns.nspname = 'public'
ORDER BY tbl.relname, con.conname;

SELECT jsonb_build_array('index', tbl.relname, idx.relname,
                         pg_get_indexdef(idx.oid), i.indisunique,
                         i.indisprimary, i.indisvalid, i.indisready)::text
FROM pg_index i
JOIN pg_class tbl ON tbl.oid = i.indrelid
JOIN pg_class idx ON idx.oid = i.indexrelid
JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
WHERE ns.nspname = 'public'
ORDER BY tbl.relname, idx.relname;

SELECT jsonb_build_array('table-security', tbl.relname, tbl.relrowsecurity,
                         tbl.relforcerowsecurity, tbl.relacl)::text
FROM pg_class tbl
JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
WHERE ns.nspname = 'public' AND tbl.relkind IN ('r', 'p')
ORDER BY tbl.relname;

SELECT jsonb_build_array('policy', schemaname, tablename, policyname,
                         permissive, roles, cmd, qual, with_check)::text
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;
SQL
}

expect_permission_denied() {
  local database=$1 statement=$2 output
  if output=$(psql_in "$database" -v VERBOSITY=verbose -c "$statement" 2>&1); then
    echo 'Synthetic permission check unexpectedly succeeded.' >&2
    return 1
  fi
  if ! grep -q 'ERROR:  42501:' <<< "$output"; then
    echo 'Synthetic permission check failed for an unexpected reason.' >&2
    return 1
  fi
}

check_role_access() {
  local visible privileges
  visible=$(psql_in "$1" -At <<'SQL'
SET ROLE rehearsal_api;
SELECT "clinicId" FROM patients ORDER BY id;
RESET ROLE;
SQL
)
  [[ "$visible" == "10000000-0000-4000-8000-000000000001" ]]
  privileges=$(psql_in "$1" -At <<'SQL'
SELECT string_agg(role_name || ':' || privilege, ',' ORDER BY role_name, privilege)
FROM (VALUES ('rehearsal_api'), ('rehearsal_ungranted')) AS roles(role_name)
CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
                   ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) AS rights(privilege)
WHERE has_table_privilege(role_name, 'public.patients', privilege);
SQL
)
  [[ "$privileges" == "rehearsal_api:SELECT" ]]
  expect_permission_denied "$1" 'SET ROLE rehearsal_api; DELETE FROM patients WHERE false;'
  expect_permission_denied "$1" 'SET ROLE rehearsal_api; UPDATE patients SET "fullName" = "fullName" WHERE false;'
  expect_permission_denied "$1" 'SET ROLE rehearsal_ungranted; SELECT id FROM patients;'

}

check_fixture_counts() {
  local counts
  counts=$(psql_in "$1" -At <<'SQL'
SELECT concat_ws(',', (SELECT count(*) FROM clinics),
  (SELECT count(*) FROM patients), (SELECT count(*) FROM clinic_memberships),
  (SELECT count(*) FROM billing_trial_claims), (SELECT count(*) FROM appointments),
  (SELECT count(*) FROM treatment_plans), (SELECT count(*) FROM clinic_subscriptions),
  (SELECT count(*) FROM billing_plan_versions), (SELECT count(*) FROM billing_payments),
  (SELECT count(*) FROM insurance_providers), (SELECT count(*) FROM insurance_policies));
SQL
)
  [[ "$counts" == "2,2,2,2,2,2,2,1,2,2,2" ]]
}

check_role_access source_clinic
check_fixture_counts source_clinic
expected=$(snapshot source_clinic)
[[ $(wc -l <<< "$expected") -eq 2 ]]
expected_catalog=$(catalog_snapshot source_clinic)
grep -q '^\["column",' <<< "$expected_catalog"
grep -q '^\["enum",' <<< "$expected_catalog"
grep -q '^\["constraint",' <<< "$expected_catalog"
grep -q '^\["index",' <<< "$expected_catalog"
dump_start=$SECONDS
docker exec "$container" pg_dump -U postgres -Fc -f /tmp/synthetic-clinics.dump source_clinic
printf 'Synthetic archive created in %ss; bytes=%s\n' "$((SECONDS - dump_start))" "$(docker exec "$container" stat -c %s /tmp/synthetic-clinics.dump)"
archive_checksum=$(docker exec "$container" sha256sum /tmp/synthetic-clinics.dump)
docker exec "$container" pg_restore --list /tmp/synthetic-clinics.dump >/dev/null
[[ "$(docker exec "$container" sha256sum /tmp/synthetic-clinics.dump)" == "$archive_checksum" ]]
# Negative control: a conflicting table forces restore to fail. A single
# transaction must roll back every archive change and preserve existing data.
psql_in conflicting_clinic <<'SQL'
CREATE TABLE public.user_profiles (sentinel text NOT NULL);
INSERT INTO public.user_profiles VALUES ('synthetic restore conflict');
SQL
conflict_catalog=$(catalog_snapshot conflicting_clinic)
if conflict_output=$(docker exec "$container" pg_restore -U postgres --exit-on-error --single-transaction -d conflicting_clinic /tmp/synthetic-clinics.dump 2>&1); then
  echo 'Conflicting restore unexpectedly succeeded.' >&2
  exit 1
fi
if ! grep -q 'relation "user_profiles" already exists' <<< "$conflict_output"; then
  echo 'Conflicting restore failed for an unexpected reason.' >&2
  exit 1
fi
[[ "$(catalog_snapshot conflicting_clinic)" == "$conflict_catalog" ]]
[[ "$(psql_in conflicting_clinic -Atc 'SELECT sentinel FROM public.user_profiles')" == "synthetic restore conflict" ]]
echo 'Verified atomic rollback of a conflicting synthetic archive restore.'
start=$SECONDS
docker exec "$container" pg_restore -U postgres --exit-on-error --single-transaction -d restored_clinic /tmp/synthetic-clinics.dump
check_role_access restored_clinic
check_fixture_counts restored_clinic
actual=$(snapshot restored_clinic)
[[ "$actual" == "$expected" ]]
actual_catalog=$(catalog_snapshot restored_clinic)
if [[ "$actual_catalog" != "$expected_catalog" ]]; then
  echo 'Restored columns, enums, constraints, indexes or access controls differ from the source.' >&2
  exit 1
fi
echo "Recovered both synthetic clinics, clinical, billing and insurance rows, columns, enums, constraints, indexes and access controls in $((SECONDS - start))s."
