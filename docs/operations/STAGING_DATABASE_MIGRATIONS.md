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
