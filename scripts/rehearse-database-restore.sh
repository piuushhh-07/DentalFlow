#!/usr/bin/env bash
set -euo pipefail

# Only synthetic fixtures, no host ports, network access or shared volumes.
# Only the encrypted set, an independent digest and a disposable drill key survive source loss.
umask 077
workspace=$(mktemp -d)
bundle="$workspace/files"
archive="$bundle/database.dump"
bucket=dentalflow-insurance-private
container=
cleanup() {
  rm -rf -- "$workspace"
  if [[ -n "$container" ]]; then docker rm -fv "$container" >/dev/null; fi
}
trap cleanup EXIT
mkdir "$bundle" "$workspace/gnupg"

now_ms() {
  node -p 'Date.now()'
}

start_cluster() {
  container=$(docker run --detach --network none --env POSTGRES_PASSWORD=synthetic "$1")
  for attempt in {1..60}; do
    # Wait for the final TCP server, not the entrypoint's temporary socket.
    if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then return 0; fi
    sleep 1
  done
  echo 'Disposable PostgreSQL cluster did not start.' >&2
  return 1
}

psql_in() {
  docker exec -i "$container" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$1" "${@:2}"
}

# Database archives do not carry cluster roles. Provision the known synthetic
# identities separately and restore their permissions from the archive.
bootstrap_roles() {
  psql_in postgres <<'SQL'
CREATE ROLE rehearsal_api NOLOGIN;
CREATE ROLE rehearsal_ungranted NOLOGIN;
SQL
}

start_cluster postgres:17
image=$(docker inspect --format '{{.Image}}' "$container")
docker exec "$container" createdb -U postgres source_clinic
bootstrap_roles

./node_modules/.bin/prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script | psql_in source_clinic
seed_clinics() {
  psql_in "$1" <<'SQL'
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
SELECT gen_random_uuid(), id, name || ' synthetic patient', '0000000000', '+910000000000', now() FROM clinics;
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
COMMIT;
SQL
}

seed_clinics source_clinic
psql_in source_clinic <<'SQL'
BEGIN;
INSERT INTO billing_trial_claims ("ownerId", "clinicId") SELECT "userId", "clinicId" FROM clinic_memberships;
INSERT INTO insurance_claims (id, "clinicId", "patientId", "policyId", type, "treatmentDetails",
                              "treatmentDate", "estimatedCost", "amountClaimed", "updatedAt")
SELECT gen_random_uuid(), "clinicId", "patientId", id, 'REIMBURSEMENT', 'Synthetic visit',
       current_date, 1250.50, 1000, now() FROM insurance_policies;
WITH documents AS (
  SELECT gen_random_uuid() AS id, "clinicId", id AS "claimId" FROM insurance_claims
)
INSERT INTO insurance_documents (id, "clinicId", "claimId", type, name, status, "storagePath", "receivedAt", "updatedAt")
SELECT id, "clinicId", "claimId", 'POLICY_COPY', 'Synthetic document', 'RECEIVED',
       concat_ws('/', "clinicId", "claimId", id, gen_random_uuid()::text || '.pdf'), now(), now()
FROM documents;
-- Synthetic roles and policy: test whether the archive preserves access controls,
-- not whether the hosted Supabase policies are configured correctly.
ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON patients TO rehearsal_api;
CREATE POLICY rehearsal_clinic_read ON patients FOR SELECT TO rehearsal_api
  USING ("clinicId" = '10000000-0000-4000-8000-000000000001'::uuid);
CREATE SCHEMA private;
CREATE FUNCTION private.rehearsal_reject_patient_delete()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $guard$
BEGIN
  RAISE EXCEPTION 'Synthetic delete guard' USING ERRCODE = '55000';
END;
$guard$;
REVOKE ALL ON FUNCTION private.rehearsal_reject_patient_delete() FROM PUBLIC;
CREATE TRIGGER rehearsal_patient_delete_guard
BEFORE DELETE ON public.patients
FOR EACH ROW EXECUTE FUNCTION private.rehearsal_reject_patient_delete();
COMMIT;
SQL

snapshot() {
  psql_in "$1" -Atc '
    SELECT jsonb_build_array(to_jsonb(c), to_jsonb(p), to_jsonb(m), to_jsonb(t),
                             to_jsonb(a), to_jsonb(tp), to_jsonb(s), to_jsonb(v),
                             to_jsonb(b), to_jsonb(i), to_jsonb(ip), to_jsonb(u),
                             to_jsonb(ic), to_jsonb(doc))::text
    FROM clinics c
    JOIN patients p ON p."clinicId" = c.id
    JOIN clinic_memberships m ON m."clinicId" = c.id
    JOIN user_profiles u ON u.id = m."userId"
    JOIN billing_trial_claims t ON t."clinicId" = c.id AND t."ownerId" = m."userId"
    JOIN appointments a ON a."clinicId" = c.id AND a."patientId" = p.id
    JOIN treatment_plans tp ON tp."clinicId" = c.id AND tp."patientId" = p.id
    JOIN clinic_subscriptions s ON s."clinicId" = c.id
    JOIN billing_plan_versions v ON v.id = s."planVersionId"
    JOIN billing_payments b ON b."clinicId" = c.id AND b."subscriptionId" = s.id
    JOIN insurance_policies ip ON ip."clinicId" = c.id AND ip."patientId" = p.id
    JOIN insurance_providers i ON i."clinicId" = c.id AND i.id = ip."providerId"
    JOIN insurance_claims ic ON ic."clinicId" = c.id AND ic."policyId" = ip.id AND ic."patientId" = p.id
    JOIN insurance_documents doc ON doc."clinicId" = c.id AND doc."claimId" = ic.id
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
                         tbl.relforcerowsecurity,
                         ARRAY(SELECT unnest(coalesce(tbl.relacl, acldefault('r', tbl.relowner)))::text ORDER BY 1))::text
FROM pg_class tbl
JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
WHERE ns.nspname = 'public' AND tbl.relkind IN ('r', 'p')
ORDER BY tbl.relname;

SELECT jsonb_build_array('policy', schemaname, tablename, policyname,
                         permissive, roles, cmd, qual, with_check)::text
FROM pg_policies
WHERE schemaname IN ('public', 'storage')
ORDER BY schemaname, tablename, policyname;

SELECT jsonb_build_array('trigger', ns.nspname, tbl.relname, g.tgname,
                         pg_get_triggerdef(g.oid), g.tgenabled)::text
FROM pg_trigger g
JOIN pg_class tbl ON tbl.oid = g.tgrelid
JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
WHERE ns.nspname IN ('public', 'storage') AND NOT g.tgisinternal
ORDER BY ns.nspname, tbl.relname, g.tgname;

SELECT jsonb_build_array('routine', ns.nspname, p.proname,
                         pg_get_function_identity_arguments(p.oid),
                         pg_get_functiondef(p.oid), p.prosecdef,
                         pg_get_userbyid(p.proowner), p.proconfig,
                         ARRAY(SELECT unnest(coalesce(p.proacl, acldefault('f', p.proowner)))::text ORDER BY 1))::text
FROM pg_proc p
JOIN pg_namespace ns ON ns.oid = p.pronamespace
WHERE ns.nspname IN ('public', 'private', 'auth', 'storage')
  AND p.prokind IN ('f', 'p', 'w')
ORDER BY ns.nspname, p.proname, pg_get_function_identity_arguments(p.oid);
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

check_delete_guard() {
  local output
  if output=$(psql_in "$1" -v VERBOSITY=verbose -c 'DELETE FROM public.patients;' 2>&1); then
    echo 'Synthetic deletion guard unexpectedly allowed a delete.' >&2
    return 1
  fi
  if ! grep -q 'ERROR:  55000: Synthetic delete guard' <<< "$output"; then
    echo 'Synthetic deletion guard failed for an unexpected reason.' >&2
    return 1
  fi
  [[ "$(psql_in "$1" -Atc 'SELECT count(*) FROM public.patients')" == 2 ]]
}

check_fixture_counts() {
  local counts
  counts=$(psql_in "$1" -At <<'SQL'
SELECT concat_ws(',', (SELECT count(*) FROM clinics),
  (SELECT count(*) FROM patients), (SELECT count(*) FROM clinic_memberships),
  (SELECT count(*) FROM billing_trial_claims), (SELECT count(*) FROM appointments),
  (SELECT count(*) FROM treatment_plans), (SELECT count(*) FROM clinic_subscriptions),
  (SELECT count(*) FROM billing_plan_versions), (SELECT count(*) FROM billing_payments),
  (SELECT count(*) FROM insurance_providers), (SELECT count(*) FROM insurance_policies),
  (SELECT count(*) FROM user_profiles), (SELECT count(*) FROM insurance_claims),
  (SELECT count(*) FROM insurance_documents WHERE "storagePath" IS NOT NULL));
SQL
)
  [[ "$counts" == "2,2,2,2,2,2,2,1,2,2,2,2,2,2" ]]
}

document_references() {
  psql_in "$1" -At <<'SQL'
SELECT json_build_array("clinicId", "claimId", id, "storagePath")
FROM insurance_documents WHERE "storagePath" IS NOT NULL;
SQL
}

# Local files model the separate object bytes. The Supabase integration job
# exercises the actual Storage API and its membership policies independently.
make_synthetic_documents() {
  local path
  psql_in source_clinic -Atc 'SELECT "storagePath" FROM insurance_documents' |
    while IFS= read -r path; do
      [[ $path =~ ^([0-9a-f-]{36}/){3}[0-9a-f-]{36}\.pdf$ ]] || return 1
      mkdir -p "$bundle/$bucket/${path%/*}"
      printf '%%PDF-1.4\n%% synthetic %s\n%%%%EOF\n' "${path%%/*}" > "$bundle/$bucket/$path"
    done
}

drill_gpg() {
  # Explicit S2K cost keeps this disposable key independent of a user's agent.
  gpg --no-options --homedir "$workspace/gnupg" --batch --quiet --no-symkey-cache \
    --no-autostart --s2k-count 65011712 \
    --pinentry-mode loopback --passphrase-fd 3 "$@" 3< "$workspace/drill.key"
}

check_role_access source_clinic
check_delete_guard source_clinic
check_fixture_counts source_clinic
expected=$(snapshot source_clinic)
[[ $(wc -l <<< "$expected") -eq 2 ]]
expected_catalog=$(catalog_snapshot source_clinic)
grep -q '^\["column",' <<< "$expected_catalog"
grep -q '^\["enum",' <<< "$expected_catalog"
grep -q '^\["constraint",' <<< "$expected_catalog"
grep -q '^\["index",' <<< "$expected_catalog"
grep -q '^\["trigger",' <<< "$expected_catalog"
grep -q '^\["routine",' <<< "$expected_catalog"
dump_start=$(now_ms)
docker exec "$container" pg_dump -U postgres -Fc -f /tmp/synthetic-clinics.dump source_clinic
checksum=$(docker exec "$container" sha256sum /tmp/synthetic-clinics.dump)
docker exec "$container" cat /tmp/synthetic-clinics.dump > "$archive"
[[ -s "$archive" ]]
dump_end=$(now_ms)
printf 'Synthetic archive created in %d ms, bytes=%s\n' "$((dump_end - dump_start))" "$(wc -c < "$archive")"

# Record the source digest while the disposable fixtures are quiescent.
make_synthetic_documents
receipt=$(document_references source_clinic | node scripts/recovery-set.mjs record "$bundle")
[[ "$receipt" =~ ^[a-f0-9]{64}$ ]]
node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))' > "$workspace/drill.key"
tar -C "$bundle" -cf - database.dump "$bucket" |
  drill_gpg --symmetric --cipher-algo AES256 --output "$workspace/archive.gpg"
encrypted_checksum=$(sha256sum "$workspace/archive.gpg")
rm -rf -- "$bundle"

# Prove the boundary: one known committed change happens after the snapshot.
# It must be present on the source and absent after restoring the earlier data.
psql_in source_clinic <<'SQL'
UPDATE clinics SET name = 'Synthetic post-backup write'
WHERE id = '10000000-0000-4000-8000-000000000001';
SQL
[[ "$(psql_in source_clinic -Atc "SELECT count(*) FROM clinics WHERE name = 'Synthetic post-backup write'")" == 1 ]]

loss_time=$(now_ms)
source_id=$container
docker rm -fv "$source_id" >/dev/null
container=
echo 'Synthetic source cluster and anonymous volumes removed before recovery.'
# Never extract the partial output of a failed decryption.
head -c 40 "$workspace/archive.gpg" > "$workspace/truncated.gpg"
if drill_gpg --output "$workspace/rejected.tar" --decrypt "$workspace/truncated.gpg" 2>/dev/null; then
  echo 'Truncated encrypted archive unexpectedly decrypted.' >&2
  exit 1
fi
echo 'Truncated encrypted archive rejected.'
# Decrypt only our own verified archive before extracting into a new directory.
[[ $(sha256sum "$workspace/archive.gpg") == "$encrypted_checksum" ]]
drill_gpg --output "$workspace/verified.tar" --decrypt "$workspace/archive.gpg"
mkdir "$bundle"
tar -C "$bundle" --no-same-owner --no-same-permissions -xf "$workspace/verified.tar"
rm -f "$workspace/verified.tar" "$workspace/drill.key"
start_cluster "$image"
[[ "$container" != "$source_id" ]]
bootstrap_roles
docker exec "$container" createdb -U postgres restored_clinic

# The SHA-256 came from the original server. Check the actual bytes on the
# new server before invoking pg_restore, including a damaged-copy control.
copy_archive() {
  docker exec -i "$container" sh -c 'umask 077; cat > /tmp/synthetic-clinics.dump' < "$archive"
}
archive_matches() {
  local actual_checksum
  actual_checksum=$(docker exec "$container" sha256sum /tmp/synthetic-clinics.dump) || return 2
  [[ "$actual_checksum" == "$checksum" ]]
}
copy_archive
archive_matches
docker exec "$container" sh -c 'printf X >> /tmp/synthetic-clinics.dump'
if archive_matches; then
  echo 'Damaged archive unexpectedly accepted.' >&2
  exit 1
else
  [[ $? == 1 ]] || exit 1
fi
echo 'Verified checksum rejection of a damaged archive before restore.'
copy_archive
archive_matches
docker exec "$container" pg_restore --list /tmp/synthetic-clinics.dump >/dev/null
restore_start=$(now_ms)
docker exec "$container" pg_restore -U postgres --exit-on-error --single-transaction -d restored_clinic /tmp/synthetic-clinics.dump
check_role_access restored_clinic
check_delete_guard restored_clinic
check_fixture_counts restored_clinic
document_references restored_clinic | node scripts/recovery-set.mjs verify "$bundle" "$receipt"
actual=$(snapshot restored_clinic)
[[ "$actual" == "$expected" ]]
actual_catalog=$(catalog_snapshot restored_clinic)
if [[ "$actual_catalog" != "$expected_catalog" ]]; then
  echo 'Restored schema, routines, triggers or access controls differ from the source.' >&2
  exit 1
fi
[[ "$(psql_in restored_clinic -Atc "SELECT count(*) FROM clinics WHERE name = 'Synthetic post-backup write'")" == 0 ]]
verified=$(now_ms)
(( dump_start <= dump_end && dump_end <= loss_time && loss_time <= restore_start && restore_start <= verified ))
printf 'Recovered both synthetic clinics on a fresh cluster. Restore and validation: %d ms. Source loss through validation: %d ms.\n' \
  "$((verified - restore_start))" "$((verified - loss_time))"
printf 'Synthetic recovery point: one post-backup write excluded. Dump start to simulated loss: %d ms.\n' "$((loss_time - dump_start))"

docker exec "$container" createdb -U postgres conflicting_clinic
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

# Reuse the isolated server and fixture set for a populated SQL upgrade and fallback.
source scripts/rehearse-populated-upgrade.sh
rehearse_populated_upgrade
