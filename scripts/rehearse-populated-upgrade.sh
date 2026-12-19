#!/usr/bin/env bash
# Sourced only by rehearse-database-restore.sh. All commands execute in its
# network-isolated PostgreSQL container. Never accept a connection string.
apply_sql_files() {
  local database=$1 file name checksum
  shift
  for file in "$@"; do
    name=${file%/*}
    name=${name##*/}
    [[ "$name" =~ ^[0-9]{14}_[a-zA-Z0-9_]+$ ]] || return 1
    checksum=$(sha256sum "$file") || return 1
    cat -- "$file" || return 1
    printf "\nINSERT INTO _prisma_migrations VALUES ('%s', '%s');\n" "$name" "${checksum%% *}"
  done | psql_in "$database"
}

synthetic_ledger() {
  psql_in "$1" -Atc 'SELECT migration_name, checksum FROM _prisma_migrations ORDER BY migration_name'
}

compare_conversion_replays() {
  local boundary=$1 historical current
  historical=$(psql_in legacy_clinic -At < scripts/migration-catalogue.sql) || return 1
  current=$(psql_in current_sql -At < scripts/migration-catalogue.sql) || return 1
  [[ $(wc -l <<< "$historical") -eq 7 && "$historical" == "$current" ]] || {
    echo "Historical and current public schema definitions differ at $boundary." >&2
    return 1
  }
  [[ $(psql_in legacy_clinic -Atc "SELECT 'CONVERTED'::\"PatientLeadStatus\"") == CONVERTED ]] || return 1
  printf 'Historical and current conversion SQL agree across seven schema categories at migration %d.\n' "$boundary"
}

catalogue_reference() {
  local database=$1 boundary=$2 report changed row query=scripts/migration-catalogue.sql
  report=$(psql_in "$database" -At < "$query") || return 1
  if [[ $(cut -d'|' -f1 <<< "$report" | paste -sd, -) != columns,constraints,enums,indexes,policies,tables,triggers ]] ||
     grep -qvE '^[a-z]+\|[1-9][0-9]*\|[a-f0-9]{64}$' <<< "$report"; then
    echo 'Incomplete public schema reference.' >&2
    return 1
  fi

  # In this isolated database only, prove that equal object counts can hide
  # a different definition and that a rollback restores the original report.
  changed=$({
    echo 'BEGIN;'
    echo "ALTER TABLE public.clinics ALTER COLUMN name SET DEFAULT 'synthetic drift';"
    cat "$query"
    echo 'ROLLBACK;'
  } | psql_in "$database" -At) || return 1
  [[ $(cut -d'|' -f1,2 <<< "$changed") == "$(cut -d'|' -f1,2 <<< "$report")" ]] || return 1
  [[ $(grep '^columns|' <<< "$changed") != "$(grep '^columns|' <<< "$report")" ]] || return 1
  [[ $(psql_in "$database" -At < "$query") == "$report" ]] || return 1
  while IFS= read -r row; do
    printf 'Schema reference %d|%s\n' "$boundary" "$row"
  done <<< "$report"
}

verify_api_grants() {
  local actual expected
  actual=$(psql_in "$1" -At < scripts/migration-api-grants.sql) || return 1
  expected=$(printf '%s|3|%d|0\n' anon "$2" authenticated "$2" service_role "$2")
  [[ "$actual" == "$expected" ]] || {
    echo 'Unexpected public application table privileges.' >&2
    return 1
  }
}

upgrade_catalog() {
  # PostgreSQL 17 may move a varchar[] -> text[] cast onto the individual
  # literals during pg_restore. Normalize only these CHECK expressions.
  # Keep every value, its order, and all surrounding predicates.
  catalog_snapshot "$1" | sed -E -f /dev/fd/3 3<<'SED'
/^\["constraint", .*"c", "CHECK / {
  s/ANY \(\(ARRAY\[('[A-Z_]+'::character varying(, '[A-Z_]+'::character varying)*)\]\)::text\[\]\)/ANY (ARRAY[\1])/g
  s/\(('[A-Z_]+'::character varying)\)::text\b/\1/g
}
SED
}

legacy_rows() {
  # Compare every column of every fixture row, including foreign keys.
  # The only newly added field on these rows must be NULL (checked separately).
  psql_in "$1" -At <<'SQL'
SELECT jsonb_agg(c ORDER BY id) FROM clinics c;
SELECT jsonb_agg(u ORDER BY id) FROM user_profiles u;
SELECT jsonb_agg(m ORDER BY id) FROM clinic_memberships m;
SELECT jsonb_agg(p ORDER BY id) FROM patients p;
SELECT jsonb_agg(a ORDER BY id) FROM appointments a;
SELECT jsonb_agg(t ORDER BY id) FROM treatment_plans t;
SELECT jsonb_agg(v ORDER BY id) FROM billing_plan_versions v;
SELECT jsonb_agg(to_jsonb(s) - 'providerCheckoutAttemptedAt' ORDER BY id) FROM clinic_subscriptions s;
SELECT jsonb_agg(b ORDER BY id) FROM billing_payments b;
SELECT jsonb_agg(i ORDER BY id) FROM insurance_providers i;
SELECT jsonb_agg(p ORDER BY id) FROM insurance_policies p;
SELECT jsonb_agg(b ORDER BY id) FROM storage.buckets b;
SQL
}

check_upgrade() {
  local database=$1
  psql_in "$database" <<'SQL'
DO $$
DECLARE failed_constraint text;
BEGIN
  IF (SELECT count(*) FROM clinic_subscriptions) <> 3
    OR EXISTS (SELECT FROM clinic_subscriptions WHERE "providerCheckoutAttemptedAt" IS NOT NULL)
    OR EXISTS (SELECT FROM billing_trial_claims)
    OR EXISTS (SELECT FROM platform_operator_grants)
  THEN RAISE EXCEPTION 'Upgrade changed subscription count or fabricated checkout, consent or operator access';
  END IF;

  IF to_regprocedure('public.can_access_insurance_storage_object(text,text)') IS NOT NULL
    OR to_regprocedure('private.can_access_insurance_storage_object(text,text)') IS NULL
    OR (SELECT count(*) FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
          AND coalesce(qual, with_check) LIKE '%private.can_access_insurance_storage_object%') <> 3
  THEN RAISE EXCEPTION 'Private Storage policy migration incomplete';
  END IF;

  BEGIN
    UPDATE clinic_subscriptions SET "trialStartedAt" = NULL WHERE status = 'TRIALING';
    RAISE EXCEPTION 'Invalid legacy trial accepted';
  EXCEPTION WHEN check_violation THEN
    GET STACKED DIAGNOSTICS failed_constraint = CONSTRAINT_NAME;
    IF failed_constraint IS DISTINCT FROM 'clinic_subscriptions_trial_dates_check' THEN RAISE; END IF;
  END;
END $$;
SQL
  verify_api_grants "$database" 0
  expect_permission_denied "$database" 'SET ROLE authenticated; SELECT id FROM billing_payments;'
}

check_coupon_history_guard() {
  psql_in "$1" <<'SQL'
BEGIN;
INSERT INTO public.platform_coupons
  ("id", "code", "version", "actorUserId", "planCodes", "percent",
   "startsAt", "endsAt", "maxRedemptions", "firstSubscriptionOnly",
   "providerOfferId", "state")
VALUES (gen_random_uuid(), 'RESTORE-GUARD', 1, gen_random_uuid(),
  ARRAY['STARTER_MONTHLY'], 10, now(), now() + interval '1 day',
  10, false, 'offer_synthetic', 'ACTIVE');

DO $test$
DECLARE
  first_id uuid;
  second_id uuid;
BEGIN
  INSERT INTO public.platform_coupon_redemptions
    ("id", "couponCode", "clinicId", "ownerUserId", "redemptionKey",
     "planCode", "originalMinor", "discountMinor", "providerOfferId",
     "status", "couponVersion", "percent", "startsAt", "endsAt",
     "expectedMinor", "termHash")
  SELECT gen_random_uuid(), 'RESTORE-GUARD', id, gen_random_uuid(),
    encode(sha256(convert_to(id::text, 'UTF8')), 'hex'),
    'STARTER_MONTHLY', 49900, 4990, 'offer_synthetic',
    'RESERVED', 1, 10, now(), now() + interval '1 day', 44910, repeat('a', 64)
  FROM public.clinics;
  SELECT id INTO STRICT first_id FROM public.platform_coupon_redemptions
    WHERE "couponCode" = 'RESTORE-GUARD'
    ORDER BY id LIMIT 1;
  SELECT id INTO STRICT second_id FROM public.platform_coupon_redemptions
    WHERE "couponCode" = 'RESTORE-GUARD' AND id <> first_id;

  BEGIN
    UPDATE public.platform_coupon_redemptions SET "originalMinor" = 50000
      WHERE id = first_id;
    RAISE EXCEPTION 'Changed immutable coupon terms';
  EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
  END;

  BEGIN
    UPDATE public.platform_coupon_redemptions SET status = 'REDEEMED'
      WHERE id = first_id;
    RAISE EXCEPTION 'Accepted a redeemed row without timestamp';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  UPDATE public.platform_coupon_redemptions
    SET status = 'REDEEMED', "redeemedAt" = now() WHERE id = first_id;
  UPDATE public.platform_coupon_redemptions
    SET status = 'RELEASED' WHERE id = second_id;

  BEGIN
    UPDATE public.platform_coupon_redemptions
      SET status = 'RESERVED', "redeemedAt" = NULL WHERE id = first_id;
    RAISE EXCEPTION 'Reopened redeemed coupon';
  EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
  END;

  BEGIN
    UPDATE public.platform_coupon_redemptions
      SET status = 'REDEEMED', "redeemedAt" = now() WHERE id = second_id;
    RAISE EXCEPTION 'Reopened released coupon';
  EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
  END;

  BEGIN
    DELETE FROM public.platform_coupon_redemptions WHERE id = first_id;
    RAISE EXCEPTION 'Deleted coupon history';
  EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
  END;

  BEGIN
    TRUNCATE public.platform_coupon_redemptions,
      public.platform_coupon_redemption_transitions;
    RAISE EXCEPTION 'Truncated coupon history';
  EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
  END;

  IF (SELECT count(*) FROM public.platform_coupon_redemptions
      WHERE "couponCode" = 'RESTORE-GUARD' AND
        ((id = first_id AND status = 'REDEEMED' AND "redeemedAt" IS NOT NULL)
         OR (id = second_id AND status = 'RELEASED' AND "redeemedAt" IS NULL))) <> 2
  THEN RAISE EXCEPTION 'Coupon history did not survive negative controls';
  END IF;
END;
$test$;
ROLLBACK;
SQL
}

rehearse_populated_upgrade() {
  local LC_ALL=C
  local files=(prisma/migrations/*/migration.sql)
  local baseline=53 staging_baseline=70 original rows upgraded start elapsed fallback_start before_ledger after_ledger
  local staging_start staging_elapsed
  # Fail if the reviewed boundary moves. Include future migrations in the upgrade.
  [[ ${#files[@]} -gt $staging_baseline &&
     ${files[staging_baseline-1]} == prisma/migrations/20261211070000_notification_read_receipts/migration.sql &&
     ${files[baseline-1]} == prisma/migrations/20261121150000_revoke_remaining_clinic_api_grants/migration.sql &&
     ${files[baseline]} == prisma/migrations/20261125100000_index_uncovered_foreign_keys/migration.sql ]] || {
    echo 'Review the historical migration boundary before rehearsing the upgrade.' >&2
    return 1
  }

  docker exec "$container" createdb -U postgres legacy_clinic
  # Minimal SQL dependencies only. The separate disposable Supabase suite
  # exercises actual authentication and private object access.
  psql_in legacy_clinic <<'SQL'
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
-- A historical migration enables RLS on this SQL-only ledger fixture.
CREATE TABLE public._prisma_migrations (migration_name text PRIMARY KEY, checksum text NOT NULL);
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS 'SELECT NULL::uuid';
CREATE SCHEMA storage;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean,
                              file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE storage.objects (bucket_id text, name text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
SQL
  # Fork at migration 45 so neither version of 46 sees the other's enum
  # value. The historical branch drives the populated upgrade and fallback.
  local conversion=20261118170000_patient_lead_conversion
  local fixture="scripts/fixtures/$conversion/migration.sql"
  [[ ${files[45]} == "prisma/migrations/$conversion/migration.sql" ]] || return 1
  sha256sum --check --status <<EOF
4ccad17e598d5c3475168207b0326002aed87ac1500e8bc46e2f9a96a13b69ca  $fixture
66d14d1bf50ba36a2db5a283b8e08644c7ede281c73994e6fbd17c02f8dcecc6  ${files[45]}
EOF
  apply_sql_files legacy_clinic "${files[@]:0:45}"
  docker exec "$container" createdb -U postgres -T legacy_clinic current_sql
  apply_sql_files current_sql "${files[@]:45:baseline-45}"
  apply_sql_files legacy_clinic "$fixture" "${files[@]:46:baseline-46}"
  compare_conversion_replays "$baseline"
  seed_clinics legacy_clinic
  psql_in legacy_clinic <<'SQL'
-- Model a legacy card-free trial, together with the two paid clinics.
UPDATE clinic_subscriptions SET status = 'CANCELLED', "cancelledAt" = now()
WHERE "clinicId" = '10000000-0000-4000-8000-000000000002';
INSERT INTO clinic_subscriptions (id, "clinicId", "planVersionId", status,
                                  "trialStartedAt", "trialEndsAt", "updatedAt")
SELECT gen_random_uuid(), "clinicId", "planVersionId", 'TRIALING', now(), now() + interval '7 days', now()
FROM clinic_subscriptions WHERE status = 'CANCELLED';
-- Deliberately seed the grants that migration 55 must remove.
GRANT ALL ON billing_plan_versions, clinic_subscriptions, billing_payments TO anon, authenticated, service_role;
SQL
  verify_api_grants legacy_clinic 3
  rows=$(legacy_rows legacy_clinic)
  [[ $(wc -l <<< "$rows") -eq 12 ]] && ! grep -q '^$' <<< "$rows" || return 1
  original=$(upgrade_catalog legacy_clinic)
  before_ledger=$(synthetic_ledger legacy_clinic)
  [[ $(wc -l <<< "$before_ledger") -eq $baseline ]]
  catalogue_reference legacy_clinic "$baseline"
  docker exec "$container" pg_dump -U postgres -Fc -f /tmp/before-upgrade.dump legacy_clinic

  start=$(now_ms)
  apply_sql_files legacy_clinic "${files[@]:baseline:staging_baseline-baseline}"
  # Reconstruct the reviewed hosted staging boundary with both historical
  # and current conversion SQL before proceeding to the pending suffix.
  apply_sql_files current_sql "${files[@]:baseline:staging_baseline-baseline}"
  compare_conversion_replays "$staging_baseline"
  [[ "$(legacy_rows legacy_clinic)" == "$rows" ]]
  [[ $(wc -l <<< "$(synthetic_ledger legacy_clinic)") -eq $staging_baseline ]]
  catalogue_reference legacy_clinic "$staging_baseline"

  # Exercise the selected-schema archive used by staging. Keep the fresh
  # target's default public schema and verify permissions after replay.
  docker exec "$container" pg_dump -U postgres -Fc --schema=public --schema=private \
    --schema=auth --schema=storage -f /tmp/staging.dump legacy_clinic
  docker exec "$container" pg_restore --list /tmp/staging.dump |
    bash scripts/staging-snapshot-restore-list.sh |
    docker exec -i "$container" sh -c 'cat > /tmp/staging.list'
  docker exec "$container" createdb -U postgres staging_fallback
  docker exec "$container" pg_restore -U postgres --exit-on-error --single-transaction \
    --use-list=/tmp/staging.list -d staging_fallback /tmp/staging.dump
  [[ "$(legacy_rows staging_fallback)" == "$rows" ]]
  [[ "$(synthetic_ledger staging_fallback)" == "$(synthetic_ledger legacy_clinic)" ]]
  [[ "$(upgrade_catalog staging_fallback)" == "$(upgrade_catalog legacy_clinic)" ]]

  staging_start=$(now_ms)
  apply_sql_files legacy_clinic "${files[@]:staging_baseline}"
  staging_elapsed=$(( $(now_ms) - staging_start ))
  check_upgrade legacy_clinic
  check_coupon_history_guard legacy_clinic
  [[ "$(legacy_rows legacy_clinic)" == "$rows" ]]
  upgraded=$(upgrade_catalog legacy_clinic)
  after_ledger=$(synthetic_ledger legacy_clinic)
  [[ $(wc -l <<< "$after_ledger") -eq ${#files[@]} ]]
  [[ "$original" != "$upgraded" ]]
  elapsed=$(( $(now_ms) - start ))
  printf 'Populated migration rehearsal: %d to %d, preserved both clinic histories and verified access controls in %d ms.\n' \
    "$baseline" "${#files[@]}" "$elapsed"
  printf 'Populated staging suffix rehearsal: %d to %d, applied in %d ms before final access and data checks.\n' \
    "$staging_baseline" "${#files[@]}" "$staging_elapsed"
  catalogue_reference legacy_clinic "${#files[@]}"
  apply_sql_files current_sql "${files[@]:staging_baseline}"
  compare_conversion_replays "${#files[@]}"

  apply_sql_files staging_fallback "${files[@]:staging_baseline}"
  check_upgrade staging_fallback
  [[ "$(legacy_rows staging_fallback)" == "$rows" ]]
  [[ "$(synthetic_ledger staging_fallback)" == "$after_ledger" ]]
  [[ "$(upgrade_catalog staging_fallback)" == "$upgraded" ]]
  echo 'Verified selected-schema fallback and forward replay from staging boundary.'

  # Restore into a different empty database, never in place. The baseline has
  # legacy grants and must stay isolated. Verify a clean forward replay as well.
  fallback_start=$(now_ms)
  docker exec "$container" createdb -U postgres fallback_clinic
  docker exec "$container" pg_restore -U postgres --exit-on-error --single-transaction \
    -d fallback_clinic /tmp/before-upgrade.dump
  [[ "$(legacy_rows fallback_clinic)" == "$rows" ]]
  [[ "$(synthetic_ledger fallback_clinic)" == "$before_ledger" ]]
  [[ "$(upgrade_catalog fallback_clinic)" == "$original" ]]
  printf 'Pre-upgrade fallback: restored and verified original rows and public catalogue in %d ms.\n' \
    "$(( $(now_ms) - fallback_start ))"
  apply_sql_files fallback_clinic "${files[@]:baseline}"
  check_upgrade fallback_clinic
  check_coupon_history_guard fallback_clinic
  [[ "$(legacy_rows fallback_clinic)" == "$rows" ]]
  [[ "$(synthetic_ledger fallback_clinic)" == "$after_ledger" ]]
  [[ "$(upgrade_catalog fallback_clinic)" == "$upgraded" ]]
  echo 'Verified forward replay from the pre-upgrade archive.'
}
