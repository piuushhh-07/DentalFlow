# DentalFlow staging database migrations

This workflow applies the repository's Prisma migrations to the **DentalFlow staging**
Supabase project only. It does not target production or the integration-test project.

## One-time setup

1. In Supabase, rotate the database password that was shared in chat.
2. Copy the PostgreSQL **direct connection** string, or the **session pooler** string
   on port `5432`. Do not use the transaction pooler on port `6543`.
3. In GitHub, open **Settings → Secrets and variables → Actions → New repository secret**.
4. Create a secret named `STAGING_DATABASE_URL` with the rotated staging connection string.
   Never commit the connection string or paste it into an issue or pull request.

The workflow validates that the connection identifies project ref
`zlloccntplmjtmqpntiy` and uses port `5432` before it can run Prisma migrations.
It refuses other projects and transaction-pooler URLs.

## Run

1. Open **Actions → Staging Prisma Migrations → Run workflow**.
2. Select `yes` only after the staging rollout review.
3. Enter the exact reviewed 40-character master commit and positive pending
   migration count from the fresh reviewed inventory.
4. Review the run logs. A changed commit, wrong count or inconsistent ledger
   fails before migration writes. The URL and password are never printed.
5. Confirm the final `prisma migrate status` reports no pending migrations.

The workflow is manual-only and serialized to prevent concurrent migration runs.

## Read-only inventory — 18 December 2026

At repository revision `90cccec`, 79 migration files exist. Staging has
70 completed names and production has 53. All completed names match the
repository; neither ledger has an unresolved execution failure. Staging
has nine pending names, beginning with clinic access transition foundation.
Production has 26 pending names, beginning with uncovered foreign-key indexes.

Before dispatching a hosted migration, compare exact SQL checksums using
`scripts/migration-readiness.mjs --explain-checksums` with an authorized
ledger export. Review every mismatch and retain the strict deployment
gate. Do not modify historical SQL or ledger digests to force a pass.

Require reviewed backup and rollback evidence before production deployment.
Recheck the inventory at the exact release revision. Apply staging first
only after the staging rollout is approved, then verify clinic access,
billing, private document access and operator permissions. Do not promote
an application revision requiring unavailable schema. Production requires
separate owner approval and an independently verified recovery point.

## Staging review at 86d4832 · 19 December 2026 UTC

80 migrations, 70 completed in order, 10 pending. The other two ledger rows were rolled back. No unfinished or duplicate completions. Of the 70, 41 match exactly, 28 match CRLF variants and one matches the original LF patient lead conversion at 68cc3e9. The replacement adds IF NOT EXISTS to the enum addition. No discrepancies remain unexplained. The original and replacement have the same outcome when the value is absent. The replacement also tolerates an existing value. The strict preflight remains blocked. Preserve the original ledger, both SQL revisions and the line-ending evidence for review. Do not use the diagnostic classifier as deployment authorization.

The private insurance bucket was empty. The populated 70 to 80 rehearsal, fallback and forward replay used synthetic data. The hosted restore gate remains open.

## Encrypted staging snapshot on an owner-controlled Linux machine

Use a trusted workstation outside GitHub Actions. This repository is public. Never post backups, key material, password files or connection strings as artifacts, issues or PRs. The script never applies migrations.

1. Freeze staging writes including Auth, webhook traffic, scheduled jobs and Storage. Verify the project and direct IPv6 connectivity. Use PostgreSQL 17 client tools, Bash, GNU coreutils and GnuPG. Run as an unprivileged operator.
2. Use an independent private filesystem outside any repository, mounted with a directory owned by this user and mode 0700. Confirm space, retention and recovery access. Keep the private decryption key on a separate recovery machine and verify access before capture. Import only the public key on the capture machine. Verify its full uppercase fingerprint with the custodian independently.
3. Obtain the trusted Supabase root certificate. Provision an owner-only 0600 libpq password file for the exact staging direct host, port 5432, database postgres and role postgres through the operator's secret manager. Use no wildcards. Do not supply a URL or password to the script.
4. Run from the repository root with paths and the public fingerprint only.

```bash
bash scripts/staging-snapshot.sh "$PRIVATE_DIRECTORY" "$PUBLIC_FINGERPRINT" "$STAGING_CA_FILE" "$STAGING_PASSFILE"
```

The script pins the direct staging host, verifies TLS and requests read-only sessions. It streams the public, private, auth and storage schemas to GnuPG without creating a plaintext dump. Storage metadata cannot recover object bytes. It stops on a nonempty bucket or a failed check. The before and after inventory checks do not replace the write freeze. No global roles, provider configuration or external objects are captured. Supply compatible roles and provider prerequisites on an isolated target.

5. Record the archive digest separately in a trusted operator log. Copy the encrypted candidate to the isolated recovery machine. Verify the digest against the independent record and require successful decryption and archive inspection.

```bash
set -euo pipefail
printf '%s  %s\n' "$TRUSTED_SHA256" "$ARCHIVE" | sha256sum --check -
umask 077
review=$(mktemp -d)
gpg --batch --decrypt "$ARCHIVE" | pg_restore --list > "$review/full.list"
bash scripts/staging-snapshot-restore-list.sh < "$review/full.list" > "$review/restore.list"
diff -u "$review/full.list" "$review/restore.list" || test "$?" = 1
```

6. Restore only to a network-isolated disposable PostgreSQL 17 instance with reviewed extensions and role prerequisites, outbound mail and payment delivery disabled. Confirm the target contains only the standard public schema owned by pg_database_owner with default permissions and the required role prerequisites. Check that the list comparison excludes only its duplicate creation. Dropping that schema first can change authenticated access. Stop if ownership differs, the filter fails, or any grant is omitted. Use pg_restore with --use-list="$review/restore.list", --exit-on-error and --single-transaction against that isolated instance. Never use --clean. Remove the sensitive list files after review. Preserve grants and policies. Compare row counts, migration names and digests, catalog fingerprints, role permissions, Auth references, bucket privacy and object counts against the frozen source. Test owner, revoked and foreign-tenant access. Rehearse fallback from the same backup and record elapsed time and the responsible operator.
7. Any failure or change to the source invalidates approval to proceed. Keep the encrypted copy under restricted retention, resolve the discrepancy and repeat the capture if needed. Require the reviewed change-control outcome and a passing strict preflight before dispatch. No production operation is covered.
