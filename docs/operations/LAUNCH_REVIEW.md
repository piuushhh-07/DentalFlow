# DentalFlow release review · 20 December 2026 UTC

**NO-GO** · 17 gates · 0 accepted · 17 remaining. Each row is in progress or blocked as indicated. Update after each evidence run against [the acceptance criteria](../COMMERCIAL_LAUNCH_GATES.md) and [roadmap](https://github.com/piuushhh-07/DentalFlow/issues/387). Record the revision and sanitized evidence. A merged change alone cannot close a gate.

Use the [hosted acceptance execution kit](./HOSTED_ACCEPTANCE_EXECUTION_KIT.md) to prepare owner-reviewed evidence runs; it does not change criteria or close a gate.

## Repository-only revalidation · 26 December 2026

- Master remains `133c191b` (#658). The verification-only local candidate is
  `5b5076c1`; it combines open PR heads #653, #654, #655, #656 and #659 with
  the pushed formatting, Windows checksum and operator-reason branches. It
  was not pushed or deployed, and no open PR was merged.
- The candidate passed 752/752 unit/security tests, 10/10 local browser tests,
  TypeScript, ESLint, Prisma validation, whole tracked-workspace formatting,
  production build and the configured dependency audit. The build skipped the
  hosted schema gate. Candidate audit found zero vulnerabilities; current
  master still reports two high mysql2/Prisma dependency findings addressed
  only in held PR #654.
- The local browser inventory is 10 tests; the hosted E2E configuration lists
  17 and was not run. An earlier report counted 35 browser tests; current
  comparison shows no deleted browser specs, so the historical count remains
  unreconciled rather than treated as intentional test removal.
- Integrated disposable database tests were not run: Docker is unavailable
  and the local PostgreSQL listener is not verified disposable. No database
  was contacted. No hosted migration, recovery, production setting change or
  payment was performed. Prior synthetic recovery evidence remains synthetic.
- PR heads/checks were revalidated: #653 validate passed; #654 audit,
  benchmark, validate and restore passed but its explicit release hold remains;
  #655 validate passed; #656 validate passed; #659 validate and guarded
  integration passed. No independent review records were present. Preserve
  review and deployment gates.
- The test inventory reports 752 unit/security tests versus the prior 748;
  the candidate includes newer master and pending PR coverage. No intentional
  test deletion was identified. All 17 launch gates remain open: **0 accepted,
  17 remaining**.

## Baseline

At `0d68005` (#644), nine additional reviewed PRs (#635–#642 and #644) had passed their applicable checks before merge. Combined master CI was requested and must be independently confirmed at the final reviewed SHA. The production alias still serves READY `bbe807a`. Staging still has 70 completed migrations, two rolled-back attempts and no unfinished entries; production has 53 completed, one rolled-back attempt and no unfinished entries. The strict production guard remains necessary. The latest READY main Preview is `a32447bb`, not the current master. No hosted billing or final acceptance has passed at this revision.

At da5f120 (#623), [master CI](https://github.com/piuushhh-07/DentalFlow/actions/runs/50361388704) and synthetic restore succeeded. Vercel build C3nqqL8W8S8ebrxsT3wU3ZyszMYP failed. The production alias still served READY bbe807a with both health routes returning HTTP 200. Staging webhook deployment 3d775cc7 was READY. Preserve the existing production alias until schema compatibility and rollback are verified.

| Gate               | State       | Evidence and outstanding acceptance                                                                                                                                                                                                                                                                                                                                        |
| ------------------ | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Webhook          | In progress | #624 addresses same-second ordering; #639 hardens evidence checks. Require actual signed Test Mode delivery, retry and reconciliation.                                                                                                                                                                                                                                     |
| 2 AutoPay          | Blocked     | Historical Starter walkthrough only; #639 requires signed authorization and processed charge evidence. All six full cycles remain open in the [matrix](../HOSTED_AUTOPAY_ACCEPTANCE_MATRIX.md).                                                                                                                                                                            |
| 3 Recovery billing | Blocked     | Exercise failed renewal, grace, read-only expiry, receipts and plan changes using matched provider and application records.                                                                                                                                                                                                                                                |
| 4 DR               | Blocked     | Historical isolated recovery and synthetic restore are not proof of current coverage. Require a fresh frozen staging backup, independent copy verification and isolated restore; prove ongoing one-hour RPO, 30-day retention and eight-hour recovery including files.                                                                                                     |
| 5 Schema           | Blocked     | Production 53/80, staging 70/80. Raw checksum differences 51 and 29 respectively. All explained by line endings and the historical patient lead conversion fixture. No unfinished entries. Owner approved staging-only reviewed reconciliation and ten pending migrations, conditional on verified fresh recovery and safety checks. Production approval remains separate. |
| 6 Security         | In progress | Production dependency audit clean; #636 requires verified email identity. Supabase native leaked-password protection remains unavailable on current plans. Verify hosted auth, private-file grants and role boundaries.                                                                                                                                                    |
| 7 Monitoring       | In progress | [Watchdog](https://github.com/piuushhh-07/DentalFlow/actions/runs/50432714014) failed after a gap exceeding one hour. #635 adds an independently installable heartbeat. Prove deployment on a stable external host, dependency alerts, receipt and rollback.                                                                                                               |
| 8 Admin            | Blocked     | MFA and permissions implemented. Require isolated operator lifecycle and clinic denial evidence.                                                                                                                                                                                                                                                                           |
| 9 Setup            | In progress | Exercise resumable setup through authorized trial on desktop and mobile.                                                                                                                                                                                                                                                                                                   |
| 10 Publication     | Blocked     | [Review checklist](../LEGAL_PUBLICATION.md), entity, domain, mail and budget approval outstanding.                                                                                                                                                                                                                                                                         |
| 11 Acceptance      | Blocked     | No complete hosted pass on this revision. #644 binds the guarded workflow to a reviewed immutable Preview; run [staging suite](../E2E_STAGING_RUNBOOK.md) and record every manual clinical, admin, booking, billing and recovery case separately.                                                                                                                          |
| 12 Operations      | In progress | #626 addresses scoped export; #640 adds bounded support queue navigation. Verify support, filters, reconciliation and audit records.                                                                                                                                                                                                                                       |
| 13 Analytics       | In progress | #626 adds registrations. Reconcile revenue, MRR, ARR, churn and conversion against fixtures and provider records.                                                                                                                                                                                                                                                          |
| 14 Controls        | Blocked     | Verify permissions, audit and tenant scope across coupons, promotions, flags, plans and announcements on compatible staging.                                                                                                                                                                                                                                               |
| 15 Help            | In progress | #642 adds searchable role-neutral help and disposable owner/staff/revocation tests. Verify hosted guidance, notification settings and support.                                                                                                                                                                                                                             |
| 16 UX              | In progress | #637 improves mobile navigation with isolated browser coverage; complete hosted keyboard, responsive and state coverage.                                                                                                                                                                                                                                                   |
| 17 Scale           | In progress | #641 provides measured disposable SQL results for all four tiers. Hosted request latency, simultaneous clinic usage and actual costs remain unverified.                                                                                                                                                                                                                    |

## Budget for owner review

Planning assumptions in USD per month before tax, subject to a current vendor quote. One [Vercel Pro](https://vercel.com/pricing) paid seat at $20 plus one [Supabase Pro](https://supabase.com/pricing) organization at $25 with two Micro projects at $10 each less $10 compute credit gives **$55/month** ($660/year). A third active Micro project adds $10/month. Confirm organization membership and billing for the inactive integration project. Add seats, usage above allowances, domain, email, external monitoring, backup storage, egress and any PITR separately. At hourly full snapshots budget 720 copies times measured compressed size plus overlap and object versions.

Keep free plans pending written approval. Before purchasing, check commercial terms, regional processing, quotas and cost alerts. Enable spend controls where available. Verify auth protection and backup settings on staging first. If costs exceed approval, pause expansion and review usage before downgrading. Verify export, restore, capacity and feature dependencies first. Never downgrade into an unsupported commercial plan or silently lose security controls.

## Independent monitoring setup

On a separately managed host with Node 24, install the reviewed scripts/production-health-monitor.mjs read-only under /opt/dentalflow. Run as an unprivileged user every five minutes with the following cron entry. No database credentials are required.

```cron
*/5 * * * * PRODUCTION_BASE_URL=https://dental-flow-brown.vercel.app /usr/bin/timeout 30s /usr/bin/node /opt/dentalflow/production-health-monitor.mjs
```

Have the external supervisor record exit status and timestamp only. Page on failure or ten minutes without a successful heartbeat. Test failure and missing-heartbeat escalation on an isolated copy. Record delivery and human acknowledgement per the [runbook](../PRODUCTION_MONITORING_RUNBOOK.md). Keep the GitHub watchdog active. Its own schedule can also be delayed.

## Evidence log · 19 December UTC

- Merged [#625](https://github.com/piuushhh-07/DentalFlow/pull/625) after validation and the [isolated PostgreSQL 17 benchmark](https://github.com/piuushhh-07/DentalFlow/actions/runs/50440222691) passed. Eight workers shared four connections. All 11,256 operations passed tenant assertions with zero errors. These measurements exclude network and application request time.

| Synthetic clinics | Operation p95 (ms) | Pool wait p95 (ms) |
| ----------------: | -----------------: | -----------------: |
|                10 |               7.83 |               5.28 |
|               100 |               4.80 |               2.84 |
|             1,000 |               3.62 |               1.93 |
|            10,000 |               2.82 |               1.45 |

- Merged [#624](https://github.com/piuushhh-07/DentalFlow/pull/624) after [CI](https://github.com/piuushhh-07/DentalFlow/actions/runs/50440217577), receiver validation and [disposable integration](https://github.com/piuushhh-07/DentalFlow/actions/runs/50440217551) passed. The latter ran 51 integration and two browser tests.
- [Staging signing probe](https://github.com/piuushhh-07/DentalFlow/actions/runs/50440512968) rejected an invalid signature and reached event ID validation for the valid signature. The probe deliberately omitted an ID. Read-only counts in both production and staging were zero billing payments and zero webhook events. Actual delivery remains blocked.
- Local PostgreSQL 17.12 recovery used an adapted native socket harness after the Docker pull exhausted local space. Two synthetic clinics and two linked synthetic documents restored from an encrypted archive in 14.395 seconds including validation. Corrupt archive and dump checks and conflict rollback passed. No hosted data was copied. This does not measure hosted recovery.
- Track the operator changes in [#626](https://github.com/piuushhh-07/DentalFlow/pull/626), authorization and dependency checks in [#627](https://github.com/piuushhh-07/DentalFlow/pull/627), watchdog in [#628](https://github.com/piuushhh-07/DentalFlow/pull/628) and owner guidance in [#629](https://github.com/piuushhh-07/DentalFlow/pull/629). Check each linked PR for current status.

## Evidence log · 20 December UTC

- The official [read-only staging preflight](https://github.com/piuushhh-07/DentalFlow/actions/runs/50598438737) passed at `cee0710`, reporting exactly ten pending migrations; its migration job was skipped. Re-run at the exact reviewed final master before writes and require the fresh verified backup and freeze. #638 extends empty-private-bucket snapshot safety to migration postflight. Do not write migration checksums or override the strict production guard.
- #635, #636, #637, #638, #639, #640, #641, #642 and #644 merged after applicable PR checks. #640 [disposable integration](https://github.com/piuushhh-07/DentalFlow/actions/runs/50598533307) and #642 [disposable integration](https://github.com/piuushhh-07/DentalFlow/actions/runs/50598790116) both passed. These are disposable—not hosted—results.
- [Measured PostgreSQL 17 benchmark](https://github.com/piuushhh-07/DentalFlow/actions/runs/50598552502) (#641): eight workers, four pooled connections; 11,256 composite operations completed, every tenant visited, zero errors. These measurements exclude network and app request time.

| Synthetic clinics | Operations | Operation p95 (ms) | Pool wait p95 (ms) |
| ----------------: | ---------: | -----------------: | -----------------: |
|                10 |        128 |               8.27 |               5.59 |
|               100 |        128 |               4.31 |               2.68 |
|             1,000 |      1,000 |               5.04 |               2.74 |
|            10,000 |     10,000 |               2.97 |               1.51 |

Keep all 17 acceptance gates open. No production mutation, hosted schema change, live payment, upgrade or purchase is authorized by this record.
