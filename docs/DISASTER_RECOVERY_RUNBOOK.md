# DentalFlow Production Backup, Restore, and Disaster Recovery Runbook

**Production recovery remains unverified.** The disposable drill below exercises synthetic data only.

**Scope:** Supabase Postgres, private Storage objects, DentalFlow application recovery, and incident coordination.  
**Safety rule:** Never test a restore against production or staging. Never copy production patient data into an unapproved environment.

## 1. Current verified environment inventory

The connected Supabase project inventory was checked on 13 December 2026.

| Environment      | Project ref            | Region         | Reported status |
| ---------------- | ---------------------- | -------------- | --------------- |
| Production       | `paelfcdieccydwvtcyeq` | ap-south-1     | ACTIVE_HEALTHY  |
| Staging          | `zlloccntplmjtmqpntiy` | ap-northeast-2 | ACTIVE_HEALTHY  |
| Integration test | `pblfnciayttdfpzkjutj` | ap-northeast-1 | INACTIVE        |

### Backup and Storage coverage on 13 December 2026

The production organization reports the Free plan. The December dashboard review of [scheduled backups](https://supabase.com/dashboard/project/paelfcdieccydwvtcyeq/database/backups/scheduled) showed no included project backups and no active point-in-time recovery (PITR). There is no verified timestamp, retention period or restore test for an independent off-site export. **Keep paid onboarding and production migrations blocked.**

At 10:14 IST on 13 December, aggregate read-only checks showed one private insurance bucket and zero public buckets in each of production and staging. Each Storage catalogue contained zero object records. No object names, contents or patient records were read. Empty buckets cannot demonstrate object recovery.

[Supabase backup documentation](https://supabase.com/docs/guides/platform/backups) recommends regular off-site exports on Free. Pro provides seven days of daily database backups. PITR is a separate paid option. Database backups cover Storage metadata only. A separate backup must preserve the file bytes, their paths and a checksum manifest. Do not upgrade a plan, export production data, activate the inactive project or change backup settings as part of a rehearsal.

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

**Interim result:** a successful local rehearsal is evidence of migration reproducibility and application test coverage only. The P0 recovery gate remains open until an authorized owner supplies dated evidence of an actual off-site database export/backup, Storage object recovery is separately demonstrated, and an isolated hosted restore drill meets the approved objectives. The local rehearsal must never be reported as a completed disaster-recovery restore.

### Synthetic archive restore

Run `bash scripts/rehearse-database-restore.sh` from the repository root with Docker, Node.js, GNU sed, tar, GnuPG, sha256sum and the locked dependencies installed. The [Synthetic database restore workflow](../.github/workflows/synthetic-database-restore.yml) also runs the script on changes to the drill, migrations, schema or dependency lockfile. No hosted credentials are needed.

1. Build two synthetic clinics from the current Prisma schema in a network-isolated PostgreSQL 17 container. Record exact counts and linked rows for clinics, user profiles, memberships, patients, appointments, treatment plans, trial claims, subscriptions, plan versions, payments, insurance providers, policies, claims and documents.
2. Compute an archive digest on the source. Pair the custom-format archive with two synthetic file copies using the check below. Encrypt the set with a one-use drill key and remove the plaintext working directory. Commit one identifiable synthetic write after the dump, then remove the source container and its anonymous volumes.
3. Reject a truncated encrypted copy. Check the encrypted archive against the original digest, decrypt it into a fresh directory and start an independent server from the same image without shared volumes or network access. Recreate only the two synthetic non-login roles. The database archive must supply the grants and policies. Reject a deliberately damaged copy by checksum before restoring the verified copy.
4. Restore in one transaction. Recompute the recovery digest from the archive, restored document references and recovered files. Require exact data and catalogue matches, including constraints, indexes, enum order, security flags, policies, non-internal triggers and routine definitions, owners and privileges. Verify the synthetic deletion guard rejects deletes on both source and restored databases. The post-backup change must be absent. The read-only role must see just its clinic and hold SELECT alone. Unauthorized reads and writes must fail with SQLSTATE 42501.
5. In a separate database, force a table conflict. The failed transaction must leave its original catalogue and sentinel row intact. The script removes the temporary archive and disposable container on exit.

Record archive size, dump time, restore and validation time, and elapsed time from simulated source loss through validation. The last measurement includes target startup and the checksum test. The dump-start-to-loss interval bounds the simulated snapshot age. Exactly one deliberately later write is excluded. These measurements cannot establish hosted recovery targets. Test managed backup retention, actual migration history, Supabase Auth, application availability and separate Storage recovery independently.

### Verify the database and document copies together

The [offline checker](../scripts/recovery-set.mjs) reads a PostgreSQL custom archive named `database.dump` and a directory named `dentalflow-insurance-private` containing the linked files in their original paths. Use a private, read-only working copy outside the repository. The checker has no database client, provider credentials or upload step.

On an approved isolated source with writes stopped for the export, supply one JSON array per line from the same snapshot as the dump. The rehearsal uses this query with unaligned, tuples-only output.

```sql
SELECT json_build_array("clinicId", "claimId", id, "storagePath")
FROM insurance_documents WHERE "storagePath" IS NOT NULL;
```

1. Run `node scripts/recovery-set.mjs record "$source_directory" < "$source_references"`. Protect the resulting SHA-256 digest separately from the archive. Only a trusted original digest can detect substitution. Never log or commit the input rows.
2. After recovery into an isolated destination, repeat the query on the restored database. Supply the original dump and independently recovered files. Run `node scripts/recovery-set.mjs verify "$restored_directory" "$trusted_digest" < "$restored_references"`. A successful result includes only the linked document count.
3. Stop on any mismatch. Account for missing or unexpected objects privately, including pending cleanup entries. An empty set cannot establish document recovery. Never delete files or rewrite the trusted digest to clear a failure.

The drill uses synthetic files on local disk and a temporary GnuPG key in the runner workspace. Its key is discarded on exit. No backup is retained. The check establishes consistency of the supplied copies. Source authenticity, key custody, remote retention and hosted Storage permissions still require separate evidence. No production export or transfer is authorized here.

### Populated upgrade and fallback

The same command also runs a [migration rehearsal](../scripts/rehearse-populated-upgrade.sh) on separate databases inside the isolated server. It rebuilds the first 53 committed migrations through `20261121150000_revoke_remaining_clinic_api_grants`, the production ledger boundary observed on 13 December. It creates two synthetic clinic histories with paid subscriptions, a legacy card-free trial and deliberately broad billing grants. It takes a pre-upgrade archive before applying the remaining SQL in order.

The drill compares clinical, financial and insurance rows, verifies billing grant removal, checks the private Storage policy references and rejects an invalid trial. It times recovery of the earlier archive into a separate empty database. It compares the original data, public catalogue and synthetic checksum ledger, then repeats the upgrade and compares both outcomes. PostgreSQL may print equivalent casts on individual text literals after restore. The catalogue comparison accounts for that change while retaining the literal values and order.

The fallback contains the old permissions. Keep it isolated. Never route traffic to it. This SQL rehearsal uses minimal Auth, Storage and migration ledger fixtures. It cannot reproduce hosted migration history, production lock duration, application availability or Supabase service behavior. Validate these independently before any production deployment.

## 2. Approved recovery objectives and ownership

On 13 December 2026, Piyush Kolte (`@piuushhh-07`) approved these internal targets and took responsibility for initial technical recovery and business escalation. **Hosted recovery remains unverified.** This decision grants no permission to spend, transfer production data, change hosted settings or perform a cutover.

| Objective                    | Approved target                                        | Hosted evidence                   |
| ---------------------------- | ------------------------------------------------------ | --------------------------------- |
| Maximum data loss (RPO)      | 1 hour for the database and private files              | No verified common recovery point |
| Maximum service outage (RTO) | 8 hours through validation of the restored application | No timed hosted drill             |
| Backup retention             | 30 days of recoverable history for both data sources   | Retained copies unverified        |

During a recovery incident, escalate any missing backup, failed access check or likely target miss to Piyush Kolte. Record the decision and impact privately. A contact channel, alternate responder, off-site destination, isolated target and any costs still require approval. Keep personal contact details and sensitive evidence outside this repository.

### Measure the targets during the drill

1. Record the simulated loss time and the most recent proven restore point for each source in UTC. Verify the database references and recovered file checksums agree at the chosen point. Subtract that common point from the loss time. A gap over 60 minutes, an inconsistent pair or an unknown timestamp fails the check.
2. Start the outage clock at the simulated service interruption. Include provisioning, restore, reconciliation, sign-in, clinic access, tenant denials and authorized file retrieval. Stop when the last required check passes. Record any failure and flag elapsed time over eight hours.
3. Verify both backup histories span the prior 30 days. Record the oldest and newest usable points, gaps and proof that retained copies can be read. Keep the backup window separate from the clinic record retention policy.

A daily database backup alone cannot meet the one-hour target. Treat each missing measurement as unverified and keep paid onboarding blocked.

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

The guarded disposable Supabase integration suite writes a single synthetic insurance PDF to an encrypted, temporary runner file. An ephemeral key and trusted SHA-256 digest stay outside the file. The test rejects damaged and truncated data and substitutions of the bucket, clinic, claim, document or object path before any deletion. It then clears the source buffer, removes the synthetic object and metadata, and reads the file again for recovery. The test discards the key and removes the file on exit. This exercises a temporary copy only. Independent key custody, backup retention and a durable object store still require a production design.

The drill records elapsed time from synthetic removal through the final access checks. It verifies that the missing object cannot be downloaded even while its metadata remains, compares restored bytes and SHA-256 before relinking metadata, and confirms that owner, other-clinic and anonymous clients cannot read unlinked bytes. After metadata restoration, the owner can read the exact original bytes, while cross-clinic and anonymous access and unauthorized overwrites remain denied. This is a local round-trip test, not evidence of an independent hosted backup or production object recovery.

If there is no supported object recovery path, record that as an explicit launch blocker and choose an approved backup mechanism.

## 5. Hosted restore drill prerequisites

Do not start until all prerequisites are met:

- The recovery owner has approved an isolated, disposable target that supports the chosen backup format. Use a separate project when required by the provider. An offline archive rehearsal can use a fresh local server.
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
9. Compare the common recovery point, elapsed outage and retained history with section 2. Record the measured values and any gaps.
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

For a read-only checksum classification, run `node scripts/migration-readiness.mjs --explain-checksums < migration-ledger.json`. It separately reports exact matches, CRLF/LF-only differences, the LF and CRLF checksums of the patient-lead conversion migration at [reviewed revision `68cc3e9`](https://github.com/piuushhh-07/DentalFlow/blob/68cc3e9480d413be2bf19bff3488a6a20a2a92e1/prisma/migrations/20261118170000_patient_lead_conversion/migration.sql), and unexplained mismatches. The diagnostic flag **does not** relax the original strict exit status, authorize deployment, edit migration files, or rewrite the ledger. Review historical SQL and actual schema state independently before approving any migration.

The diagnostic accepts a historical explanation only when the local replacement also matches the reviewed revision. Git checks out migration SQL with LF on all platforms. Mixed endings and unrelated edits require review. Never normalize a hosted checksum or mark a migration applied to clear this report.

In the [populated upgrade drill](../scripts/rehearse-populated-upgrade.sh), PostgreSQL clones the synthetic database immediately after migration 45. One copy runs the [original statement](../scripts/fixtures/20261118170000_patient_lead_conversion/migration.sql), the other runs the current migration 46 with `IF NOT EXISTS`. The drill checks both file digests before execution, compares the seven schema categories at migration 53 and at the current head, and uses the historical path for the populated upgrade, recovery and forward replay. A match establishes equivalence for this tested starting schema only. It cannot clear a mismatched ledger.

The checker does not connect to a database, access credentials, or apply migrations. A nonzero exit indicates pending migrations, incomplete or duplicate records, unexpected active migration names, missing or mismatched SHA-256 checksums, or invalid input. An applied successor after a missing predecessor is explicitly blocked and listed in `appliedAfterGap`; a clean pending batch must be a contiguous suffix of the sorted migration inventory. Review any gap rather than replaying migrations blindly. Checksums compare the exact committed SQL bytes in the local checkout to completed ledger records; use a trusted checkout with original line endings. A current ledger does not verify actual schema contents, the target project's identity, backup readiness, or authorization to deploy. Record the source environment and capture time independently. Keep the exported ledger private; do not commit it.

### Compare the deployed schema with the migration replay

1. Record the project, time, PostgreSQL major version and verified migration boundary. Stop on a gap, unfinished migration or unexpected name. Keep checksum discrepancies visible even when definitions match.
2. Use the successful **Synthetic database restore** workflow for the reviewed commit. Its `Schema reference` lines come from isolated PostgreSQL 17 databases at migration 53 and at the end of the current migration set. Only compare a matching boundary.
3. Run the single read-only [catalogue query](../scripts/migration-catalogue.sql) on the reviewed target with PostgreSQL 17 and the public schema visible. It returns only category names, counts and SHA-256 digests. Compare all seven counts and full digests with that reference. Investigate missing categories and differences before any rollout. SQL rendering can vary with the server version and search path.
4. Run the separate [API privilege query](../scripts/migration-api-grants.sql). Each of the three roles must see three billing tables in the inventory. After migration 55, require zero billing and zero other application tables with privileges for every role. Stop on a missing result or any remaining privilege. Do not exercise those privileges on hosted data.
5. Record the workflow link, matching categories and unresolved differences. The catalogue query covers public application tables and RLS flags, columns, enums, constraints, indexes, policies and user triggers. Separately check the Prisma ledger, function bodies, private Storage policies and effective user access. A match supplies no migration or recovery approval.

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

| Drill / verification date | Source backup / recovery point          | Target project ref                | Restore duration                                                       | Observed data-loss window                                          | Storage result        | Outcome                                                         | Evidence                                                                              |
| ------------------------- | --------------------------------------- | --------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 13 Dec 2026               | Synthetic PostgreSQL archive at PR #499 | Fresh server after source removal | 3,442 ms including server replacement                                  | 513 ms from dump start to simulated loss, one later write excluded | Separate test         | Passed integrity and access checks                              | [Run 49070209894](https://github.com/piuushhh-07/DentalFlow/actions/runs/49070209894) |
| 13 Dec 2026               | Synthetic migration 53 archive          | Empty fallback database           | 630 ms for upgrade and checks, 881 ms for fallback and checks          | No outage simulated                                                | SQL fixtures only     | Preserved both clinic histories through migration 70 and replay | [Run 49070209894](https://github.com/piuushhh-07/DentalFlow/actions/runs/49070209894) |
| 13 Dec 2026               | Encrypted synthetic PDF at PR #498      | Disposable local Supabase         | 105 ms including access checks                                         | No outage simulated                                                | Exact bytes recovered | Passed owner access and unauthorized access denials             | [Run 49069280520](https://github.com/piuushhh-07/DentalFlow/actions/runs/49069280520) |
| 13 Dec 2026               | Synthetic PostgreSQL archive at PR #497 | Fresh server after source removal | 1,285 ms restore and validation, 3,473 ms including server replacement | 527 ms from dump start to simulated loss, one later write excluded | Separate test         | Passed corruption, permissions and rollback controls            | [Run 49068607160](https://github.com/piuushhh-07/DentalFlow/actions/runs/49068607160) |
| 13 Dec 2026               | Synthetic PostgreSQL archive at PR #487 | Disposable runner                 | Previous script reported 0 whole seconds                               | Unmeasured                                                         | Outside this drill    | Passed same-server archive and conflict checks                  | [Run 49016032527](https://github.com/piuushhh-07/DentalFlow/actions/runs/49016032527) |
| 13 Dec 2026               | Free plan and Storage inventory         | Read-only check                   | No restore                                                             | Unknown                                                            | Zero object records   | **Blocked**                                                     | See section 1                                                                         |
| Pending                   | Approved hosted backup and object copy  | Isolated target required          | Unknown                                                                | Unknown                                                            | Unverified            | **Pending**                                                     | Attach private evidence reference                                                     |

**Launch decision** remains blocked until the recovery owner can identify an independent backup and object copy, prove recovery on an approved target and compare measured results against approved objectives.

## Hosted recovery acceptance record

Record the following in an approved private evidence location before
requesting production migration or paid onboarding approval. No patient
records, credentials, backup locations or key material belong in GitHub.

- Destination and key custody: owner-approved isolated destination and
  independent key access.
- Database and object recovery point: verified common point within 60
  minutes of simulated loss.
- Retention: recoverable database and file history spanning at least 30 days.
- Restore validation: independent restore, matched file digest and tenant
  denial checks.
- Service recovery: sign-in, access and billing verification within eight
  hours.
- Escalation: named recovery owner and alternate responder acknowledge
  outcome.

Every row requires a dated evidence reference and reviewer decision.
An unknown or failed row is a no-go. A synthetic drill, empty bucket,
successful CI run or managed database backup alone cannot satisfy this
record. This template authorizes no export, spending or hosted changes.

### Offline completeness and timing check

The private reviewer can run
`node scripts/hosted-recovery-acceptance.mjs < /path/to/private-review.json`.
Never commit the input, evidence references or actual backup material. This
checks the recorded timings and mandatory review fields; it cannot establish
whether the evidence is genuine or independently verify a backup.

Provide UTC timestamps (`YYYY-MM-DDTHH:mm:ssZ` or with three millisecond
digits) for `lossAt`, `outageStartedAt` and `serviceVerifiedAt`. Both
`database` and `objects` must contain `restorePointAt` at the same reviewed
point, `oldestUsableAt` and `newestUsableAt` as observed at the simulated
loss. Include an array `usablePointsAt` for each source containing up to
1,000 unique UTC timestamps of independently reviewed recoverable points;
its endpoints must match the recorded oldest and newest usable timestamps.
The intersection must include the restored point, cover the prior 30 days
and have no gap exceeding one hour within that window (including the
interval from the newest common point to simulated loss). A continuous
recovery history can be represented by verified hourly points; do not
invent points from just the earliest and latest dates.

In `checks`, each named item in the verifier requires a reviewer-marked
`verified: true` and a nonempty private `evidence` reference. The tool prints
only fixed finding names and aggregate elapsed milliseconds. Missing or
out-of-bounds measurements return `no-go`.

A `review-ready` result is not launch approval. The owner must independently
review the cited evidence and explicitly approve every hosted change.
For the production migration workflow, record the exact reviewed master
commit and pending count in the private approval; provide those values in the
workflow dispatch. Separately affirm recovery and staging acceptance only
when both have been reviewed. The workflow checks these acknowledgments and
exact inventory but cannot independently establish backup authenticity or
approval authority. Keep the private review record outside GitHub.
