# DentalFlow Production Monitoring and Incident Response Runbook

**Status:** Initial no-cost readiness audit completed; alert delivery and incident rehearsal remain unverified.  
**Tracking:** GitHub issue #326.  
**Evidence date:** 2026-12-03.  
**Safety:** This document contains operational metadata only. Never place patient data, access tokens, webhook bodies, or secrets in monitoring events.

## 1. Production deployment and monitoring baseline

The Vercel project inventory reported:

- Project: `dental-flow`.
- Latest production deployment: READY, deployment `dpl_5AunsW9ndTQkz4pHhNdjfqrZ5mzR`.
- Source commit: `6056b3b0de3210e90290921c24f6bd78ab65d0c5`.
- Custom domain: `dental-flow-brown.vercel.app`.
- Vercel SSO protection is enabled for deployments other than custom domains; password protection is disabled.
- Vercel Observability Plus is not enabled for the team. A read-only configuration request returned `Observability Plus is not enabled`. Do not assume advanced metrics, alerting, or extended retention are available.

A read-only Vercel runtime-error summary for the preceding 24 hours returned three error groups, all related to sign-in profile persistence and Prisma `P2002` conflicts. The most recent group reported five occurrences and last appeared on 2026-12-02 at 19:07 UTC. This is an investigation item, not proof of a current incident or an alert delivery.

A grouped Vercel production runtime-log query for the most recent 50 minutes returned two informational records and no error-level group. This short window does not establish continuous monitoring.

A read-only Supabase production unified-log aggregation for the preceding 24 hours returned these counts:

| Source     | Records |
| ---------- | ------: |
| Supavisor  |      94 |
| PgBouncer  |      79 |
| Auth       |      46 |
| Edge       |      44 |
| Postgres   |      38 |
| Auth audit |      20 |
| Realtime   |       4 |
| Storage    |       2 |

These are source counts only; log contents were not exported. Counts do not establish service health, alert coverage, or successful delivery to an on-call responder.

## 2. Health endpoints

| Endpoint               | Purpose                                                                      | Dependency coverage                                                                            |
| ---------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `GET /api/health/live` | Process liveness; returns a minimal `ok` response when the route can execute | No external dependency                                                                         |
| `GET /api/health`      | Existing readiness probe                                                     | PostgreSQL query only; 1-second acquisition, 4-second transaction and 5-second response limits |

The liveness endpoint deliberately does not query the database, Supabase Auth, Storage, Razorpay, or email. It must not be used as a dependency-health signal. The readiness endpoint currently checks only PostgreSQL. It limits transaction acquisition to one second, the database transaction to four seconds, and the public response to five seconds; failures return a generic degraded response without exposing database error details.

Do not add secrets, project references, connection details, patient identifiers, or raw provider payloads to either response. Liveness is intentionally public and returns no internal diagnostics.

A GitHub Actions workflow, `.github/workflows/production-health-monitor.yml`, is included as a no-cost synthetic monitor. It is merged to the default branch and is configured to check the public liveness and PostgreSQL readiness contracts every 15 minutes; it can also be started manually. Repository run history currently proves one successful manual execution, but no scheduled execution was found in the latest 100 runs at the time of this check. A failed check produces a failed GitHub Actions run. This is not equivalent to a verified paging system: email/push delivery depends on repository notification settings and has not been tested. The workflow does not send patient data or secrets.

### Latest repository verification — 2026-12-03

- PR #333 is merged at `ae642961d4849d769b204a0328cacf599a5b45e0`. Its readiness endpoint now bounds PostgreSQL acquisition (1 second), transaction execution (4 seconds), and the public response (5 seconds).
- PR validation run [47067377509](https://github.com/piuushhh-07/DentalFlow/actions/runs/47067377509) completed successfully, including unit tests, typecheck, lint, Prisma validation, formatting, and build.
- Post-merge master CI run [47076311177](https://github.com/piuushhh-07/DentalFlow/actions/runs/47076311177) completed successfully.
- The production health monitor has one verified manual run: [47062506669](https://github.com/piuushhh-07/DentalFlow/actions/runs/47062506669), successful. No scheduled execution was present in the repository's latest 100 workflow runs at the time of this check.
- Alert routing, responder acknowledgement, dependency-specific Auth/Storage/payment/job signals, and tabletop rehearsal remain unverified. A successful GitHub Actions run is not proof of alert delivery.

## 3. Dependency inventory and required signals

| Dependency                   | Current evidence                                                                    | Required monitoring signal                                                  | Owner |
| ---------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ----- |
| Next.js application / Vercel | Latest production deployment is READY; runtime error summaries are queryable        | External HTTP availability, 5xx rate, latency, deployment failure           | TBD   |
| Supabase Auth                | Auth and auth-audit log sources exist                                               | Auth error rate, elevated sign-in failures, provider availability           | TBD   |
| Supabase Postgres / pooler   | Database-only readiness probe; Supavisor, PgBouncer, and Postgres log sources exist | Connection saturation, query failures, pool wait/timeout trend              | TBD   |
| Supabase Storage             | Storage log source exists; no object-level synthetic check evidenced                | Upload/download failure rate and private-object access smoke test           | TBD   |
| Razorpay checkout/webhooks   | Webhook route exists; no live transaction or alert rehearsal evidenced              | Signature/processing failures, webhook delivery lag, reconciliation backlog | TBD   |
| Scheduled jobs               | WhatsApp reminder route exists; `vercel.json` currently declares no cron schedule   | Last-success timestamp, execution failures, overdue-job alert               | TBD   |
| Email delivery               | No production email provider or delivery workflow verified in this audit            | Provider rejection/bounce/failure rate, if email is enabled                 | TBD   |

WhatsApp reminders remain deferred. Do not enable the existing cron route or add a schedule as part of this task.

## 4. Alert policy proposal — not yet configured

Use the following as starting thresholds for an approved monitoring provider. Tune them against real traffic before treating them as service-level objectives.

| Signal                          | Initial trigger                                                               | Severity |
| ------------------------------- | ----------------------------------------------------------------------------- | -------- |
| Public application availability | Two consecutive failed probes over five minutes                               | P1       |
| HTTP 5xx rate                   | Above 5% for five minutes with a minimum request volume                       | P1       |
| Application latency             | p95 above 2 seconds for ten minutes                                           | P2       |
| Database connectivity           | Readiness probe fails for two consecutive checks                              | P1       |
| Database pool saturation        | Above 80% for five minutes, if a trustworthy metric is available              | P2       |
| Auth failures                   | Sustained unexpected failure increase, excluding expected invalid credentials | P2       |
| Storage operations              | Sustained server-side upload/download failures                                | P2       |
| Razorpay webhook processing     | Repeated 5xx responses or a growing unprocessed-event backlog                 | P1       |
| Scheduled job                   | Missed expected run or repeated failed executions                             | P2       |

Alert only on aggregated, low-cardinality signals. Never include email addresses, patient or clinic IDs, document paths, authorization headers, payment identifiers, request bodies, or full exception payloads in notification text.

**Provider and routing status:** No monitoring provider, paid add-on, alert destination, or responder address was configured or changed during this audit. The intended responder and backup responder are TBD. Synthetic alert receipt is therefore NOT VERIFIED.

## 5. Incident severity and response

| Severity      | Example                                                                                                                            | Initial response                                                                               |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| P1 — Critical | Application unavailable, broad sign-in outage, database unavailable, suspected data exposure, or payment processing broadly broken | Acknowledge immediately; incident lead coordinates technical response and clinic communication |
| P2 — High     | Major feature degraded, Storage failures, repeated webhook/job failures, or sustained latency                                      | Acknowledge within the agreed support window; assign an owner and workaround                   |
| P3 — Normal   | Isolated non-critical defect with a safe workaround                                                                                | Track in the issue queue and communicate in the normal support window                          |

### Response checklist

1. Record the alert time, affected service, deployment, and observed impact.
2. Assign one incident lead and one technical owner; record the next update time.
3. Use aggregate logs and request/deployment identifiers for investigation. Do not copy patient content or secrets into tickets or chat.
4. Determine whether the issue is ongoing, deployment-related, provider-related, or limited to one clinic.
5. For a suspected bad deployment, compare the current deployment with the last known-good READY deployment. Rehearse rollback and forward-fix procedures before relying on them during an incident.
6. Obtain explicit approval before production rollback, credential changes, DNS changes, data repair, or destructive operations.
7. Communicate impact, workaround, and next update to affected clinics without disclosing another clinic's information.
8. Record timeline, root cause, recovery action, data-integrity checks, and follow-up work after resolution.

### Clinic communication template

> We are investigating a service issue affecting [service/feature]. Your clinic's data is not being shared with other clinics. Current impact: [known impact]. Workaround: [if available]. We will provide the next update by [time]. Please avoid repeating payments or creating duplicate records while the issue is being investigated.

Use only statements verified for the specific incident; do not promise data integrity or recovery until checked.

## 6. Release and recovery rehearsal

Before broad paid-clinic rollout, record a tabletop rehearsal covering:

- Detecting a synthetic availability or application-error alert.
- Confirming the intended responder receives and acknowledges it.
- Identifying the affected deployment and comparing it with the last known-good deployment.
- Choosing rollback versus forward-fix, with explicit approval gates.
- Verifying health after recovery and checking critical workflows with synthetic accounts/data.
- Sending a clinic update and recording the incident timeline.

**Rehearsal result:** NOT RUN. No production traffic was intentionally disrupted and no rollback was initiated during this audit.

## 7. Outstanding owner actions

- Select a monitoring provider that fits the approved budget; confirm what the current Vercel plan actually includes.
- Name the primary and backup responders and provide an approved alert destination.
- Configure production-only alert routing and demonstrate receipt of a synthetic alert.
- Add dependency-specific checks only where the provider endpoint and safe timeout behavior are documented.
- Establish support intake, response hours, and clinic escalation contacts.
- Run and record the tabletop rollback/forward-fix rehearsal.
- Revisit the recent sign-in profile persistence `P2002` runtime-error cluster and record whether it is resolved on the current deployment.

**Conclusion:** This change adds a dependency-free liveness endpoint and records the observed monitoring gaps. Production monitoring, alert routing, responder ownership, synthetic alert delivery, and rollback rehearsal remain **UNVERIFIED**. Do not close issue #326 based on this documentation or endpoint alone.
