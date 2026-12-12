# DentalFlow Production Backup, Restore, and Disaster Recovery Runbook

**Status:** Prepared; operational verification and restore drill still required.  
**Scope:** Supabase Postgres, private Storage objects, DentalFlow application recovery, and incident coordination.  
**Safety rule:** Never test a restore against production or staging. Never copy production patient data into an unapproved environment.

## 1. Current verified environment inventory

The connected Supabase project inventory was checked on 2026-12-03:

| Environment      | Project ref            | Region         | Reported status |
| ---------------- | ---------------------- | -------------- | --------------- |
| Production       | `paelfcdieccydwvtcyeq` | ap-south-1     | ACTIVE_HEALTHY  |
| Staging          | `zlloccntplmjtmqpntiy` | ap-northeast-2 | ACTIVE_HEALTHY  |
| Integration test | `pblfnciayttdfpzkjutj` | ap-northeast-1 | INACTIVE        |

A healthy project status does **not** establish backup coverage, PITR retention, or restoreability. The connected Supabase project tools do not expose the account's backup configuration or perform a point-in-time restore. Those facts must be captured from the Supabase Dashboard by an authorized project owner.

### 2026-12-03 read-only plan and provider-documentation check

- The connected Supabase organization **Airnoxae Technologies** reports plan **Free**. The production project remains `ACTIVE_HEALTHY` in `ap-south-1` on PostgreSQL 17.12.0.000. Project health is not backup evidence.
- Supabase's current [Database Backups documentation](https://supabase.com/docs/guides/platform/backups) says automatic daily backups are provided on Pro, Team, and Enterprise projects; Free projects are advised to create regular off-site exports using `supabase db dump`. Therefore, do not assume managed daily backups are available to this Free organization.
- The same documentation says database backups **do not include Storage API object bytes**. They preserve Storage metadata only; deleted object bytes are not restored by restoring an older database backup. Private Storage therefore needs a separate, tested object-recovery path.
- Supabase documents PITR as a paid add-on for Pro, Team, and Enterprise, with a minimum Small compute add-on. No PITR enablement, retention window, backup listing, or off-site export was verified by this read-only check.
- No plan upgrade, PITR add-on, export, restore, project activation, or Storage change was performed. Do not incur costs or change provider configuration without explicit owner approval.

**Evidence boundary:** organization plan and provider documentation are verified; the existence, freshness, completeness, and recoverability of any actual production backup/export remain **UNVERIFIED** until dashboard/export evidence is attached.

### No-cost local rehearsal while hosted capacity is unavailable

The organization currently has two active Free-plan projects (production and staging) and one inactive integration project. Do not create another hosted project, reactivate the inactive project, or pause production/staging to make room for a drill. A local rehearsal is the safe interim option and requires no Supabase hosted-project slot.

This rehearsal validates the repository's ability to rebuild its schema from committed Prisma migrations and run its automated synthetic-data tests. It is **not** a restore of a Supabase-managed production backup, does not establish production backup freshness, and does not prove recovery of production Storage object bytes.

Run only from a clean checkout on a developer workstation with Docker available and no production/staging credentials loaded:

1. Confirm the shell is not configured with production or staging DATABASE_URL, DIRECT_URL, Supabase service-role keys, or Storage credentials. Use a newly created local-only PostgreSQL database/container and a local-only connection string.
2. Install the locked dependencies with `npm ci`.
3. Validate the committed Prisma schema with `npm run db:validate`.
4. Apply the committed migrations to the empty local database using `npm run db:migrate:deploy` with the local-only database URL.
5. Run the repository suite with `npm test`. This covers automated application/unit contracts and does not, by itself, prove a hosted backup restore.
6. Record the local Postgres version, migration head, test run, and any failures. Destroy only the disposable local database/container after retaining non-sensitive logs.

Do not point these commands at a hosted database. In particular, `db:migrate:deploy` is a schema-changing operation: the local-only URL must be checked before execution. Do not invent or use production-derived fixtures; use only repository-owned synthetic fixtures.

**Interim result:** a successful local rehearsal is evidence of migration reproducibility and application test coverage only. The P0 recovery gate remains open until an authorized owner supplies dated evidence of an actual off-site database export/backup, Storage object recovery is separately demonstrated, recovery objectives/owners are approved, and an isolated hosted restore drill passes. The local rehearsal must never be reported as a completed disaster-recovery restore.

### Synthetic archive restore

Run `bash scripts/rehearse-database-restore.sh` from the repository root after installing the locked dependencies. The script starts PostgreSQL 17 inside a temporary Docker container with external networking disabled. It creates two synthetic clinics from the application schema, writes a custom-format archive, restores into an empty database, and compares complete linked synthetic clinic, patient, membership, trial claim, appointment, treatment plan, subscription, billing plan, payment, insurance provider and policy rows against the source. Exact per-table fixture counts are checked before and after restoration to catch missing or additional rows. Provider references are local synthetic strings; no Razorpay calls are made. It also compares public-schema column definitions, enum ordering, constraints, indexes, validation flags, table security flags, grants, and policy definitions. Before and after restoration, a synthetic read-only role must see exactly its assigned clinic and have only SELECT table privileges; an ungranted role must have none. Delete, update, and ungranted read attempts must fail with PostgreSQL insufficient-privilege SQLSTATE 42501, not merely any SQL error. The archive is checked for a readable manifest and stable SHA-256 digest before restoration. The rehearsal fails if the column, enum, constraint, or index inventory is empty, the restored catalog differs, or the synthetic access check fails. The GitHub Actions **Synthetic database restore** workflow runs this check when the drill, Prisma schema, or dependency lockfile changes and supports manual runs. The synthetic roles are created within the isolated PostgreSQL instance and shared by its two databases; this does not verify restoration of cluster-wide roles or hosted identity configuration.

The archive rehearsal also records dump duration and archive size. A separate disposable database contains a deliberately conflicting table with a synthetic sentinel row. The restore must fail for that specific conflict, roll back all archive changes, and preserve the original catalog and sentinel before proceeding to the successful restore in the empty target. This negative control verifies atomic failure handling, not production recovery.

This measures recovery of a small PostgreSQL dataset. Hosted migrations, Supabase Auth, private object bytes, production retention and recovery time at production volume require separate drills.

## 2. Record the recovery objectives before the drill

Complete this table with the business owner and technical recovery owner. Do not publish unapproved targets as commitments.

| Item                                               | Required recorded value                                     |
| -------------------------------------------------- | ----------------------------------------------------------- |
| Database RPO (maximum acceptable data loss)        | **TBD — owner approval required**                           |
| Database RTO (maximum acceptable restoration time) | **TBD — owner approval required**                           |
| Storage-object RPO / RTO                           | **TBD — verify separately**                                 |
| Backup retention requirement                       | **TBD — confirm clinic/legal requirements and plan limits** |
| Technical recovery owner                           | **TBD — name and contact**                                  |
| Business decision / escalation owner               | **TBD — name and contact**                                  |
| Incident communication channel                     | **TBD**                                                     |
| Last verified backup timestamp                     | **TBD — attach dashboard evidence**                         |
| PITR enabled and earliest/latest recoverable time  | **TBD — attach dashboard evidence**                         |

Proposed paid-launch targets are a one-hour maximum data-loss window, service restoration within eight hours, and 30 days of recoverable history. Evaluate database and private-document backups separately against those targets. Supabase Pro’s seven daily database backups alone do not cover the proposed window or retention. Agree on ownership, cost and backup design and verify a timed restore before publishing a customer commitment.

## 3. Verify database backup and PITR configuration

An authorized owner should open the **production** project in Supabase Dashboard and inspect the project's database backup settings.

Record, with a timestamp:

- Current Supabase plan and whether automated backups are included.
- Automated backup frequency and retention window.
- Whether Point-in-Time Recovery (PITR) is enabled.
- Earliest and latest recoverable timestamps shown by Supabase.
- Any exclusions, restore limitations, or plan upgrade requirements.
- Evidence link or securely stored screenshot (do not commit credentials or patient data).

If the current plan does not meet the approved RPO/retention target, record the gap and obtain explicit billing approval before upgrading. Do not change plans or enable paid add-ons without approval.

## 4. Verify private Storage recovery separately

Database backups do not, by themselves, prove that private Storage object bytes are recoverable.

Inventory the buckets used by DentalFlow (including insurance documents and other patient/clinic attachments) and record:

- Bucket name, private/public status, object count/size where available.
- Object lifecycle and deletion behavior.
- Whether object bytes are covered by a supported backup/export/versioning mechanism.
- Whether Storage metadata and actual object bytes can be restored consistently.
- The documented recovery path and expected RPO/RTO for each bucket.

Use synthetic files for testing. Never download or copy patient documents for a drill.

The guarded disposable Supabase integration suite rehearses recovery of a synthetic insurance document. It verifies that the missing object cannot be downloaded even while its metadata remains, compares restored bytes and SHA-256 before relinking metadata, and confirms that owner, other-clinic and anonymous clients cannot read unlinked bytes. After metadata restoration, the owner can read the exact original bytes, while cross-clinic and anonymous access and unauthorized overwrites remain denied. This is a local round-trip test, not evidence of an independent hosted backup or production object recovery.

If there is no supported object recovery path, record that as an explicit launch blocker and choose an approved backup mechanism.

## 5. Isolated restore drill — prerequisites

Do not start until all prerequisites are met:

- A separate disposable Supabase project has been created and explicitly approved for the drill.
- Its project ref is recorded and independently checked against both production and staging refs.
- The project is in an appropriate region and plan for the restore mechanism.
- Cost, retention, access, and deletion/cleanup owner are approved.
- The source backup/PITR timestamp is selected and documented.
- The drill uses synthetic data only, or an explicitly approved sanitized backup. Default to synthetic-only; do not copy live patient data.
- Required application secrets are configured only in a dedicated test environment, never copied into production or staging.

The existing integration-test project was reported INACTIVE during the 2026-12-03 inventory. Do not reactivate or reuse it without separate approval. A Supabase development branch is not a substitute for a production backup restore; development branches do not carry production data.

## 6. Restore drill procedure

1. Capture the source backup/PITR timestamp and the intended recovery point.
2. Restore to the approved disposable target using the recovery method supported by the selected Supabase plan.
3. Record start time, completion time, selected recovery point, and any provider errors.
4. Verify schema and migration history. Compare expected migration versions and inspect for missing or unexpected objects.
5. Verify critical relational integrity: clinic ownership, memberships, patients, appointments, treatment plans, invoices/payments, and insurance records. Use counts or synthetic fixtures only; do not expose patient values in the report.
6. Verify RLS is enabled on exposed clinic-data tables and test representative owner/staff access boundaries.
7. Verify Storage buckets, object metadata, object bytes, and access policies independently using synthetic files.
8. Configure the app against the isolated target only and run a minimal smoke test: sign-in, clinic selection, patient list, appointment list, and authorized document access.
9. Record any data-loss window relative to the chosen recovery point and total elapsed restore time.
10. Clean up the disposable target only after evidence is retained and the recovery owner approves cleanup.

## 7. Pass/fail criteria

The drill passes only when:

- Database backup/PITR coverage and retention are evidenced against the approved objectives.
- Restore completes into the isolated target without production/staging changes.
- Schema, migrations, relationships, and representative RLS boundaries validate.
- Private Storage object recovery is independently demonstrated, or its limitation is explicitly accepted by the business owner with a remediation plan.
- The achieved RPO/RTO are measured and meet the approved objectives.
- The runbook, evidence location, recovery owners, and escalation path are recorded.

Any missing evidence, failed relationship check, RLS regression, missing object bytes, or objective miss is a **FAIL**. Do not mark disaster recovery verified based only on the presence of a backup or a healthy project status.

### Read-only migration ledger comparison

From the intended project's authorized SQL console, export the result of this read-only query as a JSON array:

```sql
SELECT migration_name, checksum, finished_at, rolled_back_at
FROM public."_prisma_migrations"
ORDER BY migration_name;
```

Use a current, trusted checkout and run:

```sh
node scripts/migration-readiness.mjs < migration-ledger.json
```

For a read-only checksum classification, run `node scripts/migration-readiness.mjs --explain-checksums < migration-ledger.json`. It separately reports exact matches, CRLF/LF-only differences, the previously reviewed checksum for the patient-lead conversion migration at historical revision `68cc3e9`, and unexplained mismatches. The diagnostic flag **does not** relax the original strict exit status, authorize deployment, edit migration files, or rewrite the ledger. Review historical SQL and actual schema state independently before approving any migration.

The checker does not connect to a database, access credentials, or apply migrations. A nonzero exit indicates pending migrations, incomplete or duplicate records, unexpected active migration names, missing or mismatched SHA-256 checksums, or invalid input. An applied successor after a missing predecessor is explicitly blocked and listed in `appliedAfterGap`; a clean pending batch must be a contiguous suffix of the sorted migration inventory. Review any gap rather than replaying migrations blindly. Checksums compare the exact committed SQL bytes in the local checkout to completed ledger records; use a trusted checkout with original line endings. A current ledger does not verify actual schema contents, the target project's identity, backup readiness, or authorization to deploy. Record the source environment and capture time independently. Keep the exported ledger private; do not commit it.

## 8. Incident execution guardrails

- Declare the incident and assign one incident lead.
- Preserve relevant logs and timestamps before making changes.
- Identify the last known-good recovery point and estimate the data-loss window.
- Obtain business-owner approval for the recovery point and user-impact trade-off.
- Restore only to an isolated target first; validate before any production cutover.
- Production cutover, DNS changes, credential rotation, and destructive actions require separate explicit approval.
- Communicate status, impact, and next update time to affected clinics.
- After recovery, reconcile any transactions created after the recovery point using an approved, audited procedure.

## 9. Evidence log

| Drill / verification date | Source backup / recovery point | Target project ref | Restore duration | Observed data-loss window | Storage result | Outcome     | Evidence |
| ------------------------- | ------------------------------ | ------------------ | ---------------- | ------------------------- | -------------- | ----------- | -------- |
| Not run                   | —                              | —                  | —                | —                         | Not verified   | **PENDING** | —        |

**Current conclusion:** This runbook makes the recovery procedure actionable, but DentalFlow disaster recovery remains **UNVERIFIED** until the Supabase Dashboard configuration is evidenced and an approved isolated restore drill passes.
