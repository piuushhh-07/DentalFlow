# DentalFlow release review · 19 December 2026 UTC

**NO-GO** · 17 gates · 0 accepted · 17 remaining. Each row is in progress or blocked as indicated. Update after each evidence run against [the acceptance criteria](../COMMERCIAL_LAUNCH_GATES.md) and [roadmap](https://github.com/piuushhh-07/DentalFlow/issues/387). Record the revision and sanitized evidence. A merged change alone cannot close a gate.

## Baseline

At da5f120 (#623), [master CI](https://github.com/piuushhh-07/DentalFlow/actions/runs/50361388704) and synthetic restore succeeded. Vercel build C3nqqL8W8S8ebrxsT3wU3ZyszMYP failed. The production alias still served READY bbe807a with both health routes returning HTTP 200. Staging webhook deployment 3d775cc7 was READY. Preserve the existing production alias until schema compatibility and rollback are verified.

| Gate               | State       | Evidence and outstanding acceptance                                                                                                                                                                                                                              |
| ------------------ | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Webhook          | In progress | #624 addresses same-second ordering. Require a fresh signed Test Mode delivery, retry and reconciliation.                                                                                                                                                        |
| 2 AutoPay          | Blocked     | Historical Starter walkthrough only. All six full cycles remain open in the [matrix](../HOSTED_AUTOPAY_ACCEPTANCE_MATRIX.md).                                                                                                                                    |
| 3 Recovery billing | Blocked     | Exercise failed renewal, grace, read-only expiry, receipts and plan changes using matched provider and application records.                                                                                                                                      |
| 4 DR               | Blocked     | Synthetic restore only. Assign primary and backup operators, independent encrypted store, keys and isolated target. Measure hourly coverage, 30-day retention and eight-hour recovery including private files.                                                   |
| 5 Schema           | Blocked     | Production 53/80, staging 70/80. Raw checksum differences 51 and 29 respectively. All explained by line endings and the historical patient lead conversion fixture. No unfinished entries. Review and approve reconciliation separately before hosted migration. |
| 6 Security         | In progress | Production npm audit clean. Supabase flags leaked-password protection on both. Review production insurance helper grants, hosted auth and role boundaries.                                                                                                       |
| 7 Monitoring       | In progress | [Watchdog](https://github.com/piuushhh-07/DentalFlow/actions/runs/50432714014) failed after a gap exceeding one hour. Prove independent probes, dependency alerts, receipt and rollback.                                                                         |
| 8 Admin            | Blocked     | MFA and permissions implemented. Require isolated operator lifecycle and clinic denial evidence.                                                                                                                                                                 |
| 9 Setup            | In progress | Exercise resumable setup through authorized trial on desktop and mobile.                                                                                                                                                                                         |
| 10 Publication     | Blocked     | [Review checklist](../LEGAL_PUBLICATION.md), entity, domain, mail and budget approval outstanding.                                                                                                                                                               |
| 11 Acceptance      | Blocked     | No complete hosted pass on this revision. Run [staging suite](../E2E_STAGING_RUNBOOK.md) and record every manual clinical, admin, booking, billing and recovery case separately.                                                                                 |
| 12 Operations      | In progress | #626 addresses scoped export. Verify support, filters, reconciliation and audit records.                                                                                                                                                                         |
| 13 Analytics       | In progress | #626 adds registrations. Reconcile revenue, MRR, ARR, churn and conversion against fixtures and provider records.                                                                                                                                                |
| 14 Controls        | Blocked     | Verify permissions, audit and tenant scope across coupons, promotions, flags, plans and announcements on compatible staging.                                                                                                                                     |
| 15 Help            | In progress | Check contextual guides, search, demo, notification settings and support with each role.                                                                                                                                                                         |
| 16 UX              | In progress | Complete keyboard, responsive and state coverage across the app.                                                                                                                                                                                                 |
| 17 Scale           | In progress | #625 instruments query plans. Validate all four tiers, concurrency, isolation, pool waits and actual infrastructure costs.                                                                                                                                       |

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
