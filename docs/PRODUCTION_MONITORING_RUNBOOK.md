# DentalFlow Production Monitoring and Incident Response Runbook

The owner acknowledged one manual drill in GitHub and email, then led a paper rollback decision. Scheduled monitoring coverage, backup escalation and recovery in an isolated environment remain open.

**Tracking:** GitHub issue #326.

**Baseline:** 2026-12-03. **Last drill:** 2026-12-14.

**Safety:** This document contains operational metadata only. Never place patient data, access tokens, webhook bodies, or secrets in monitoring events.

## 1. Production deployment and monitoring baseline

The original 3 December Vercel project inventory reported the following.

- Project: `dental-flow`.
- Production deployment at that review: READY, deployment `dpl_5AunsW9ndTQkz4pHhNdjfqrZ5mzR`.
- Source commit: `6056b3b0de3210e90290921c24f6bd78ab65d0c5`.
- Custom domain: `dental-flow-brown.vercel.app`.
- Vercel SSO protection is enabled for deployments other than custom domains; password protection is disabled.
- Vercel Observability Plus is not enabled for the team. A read-only configuration request returned `Observability Plus is not enabled`. Do not assume advanced metrics, alerting, or extended retention are available.

A read-only Vercel runtime-error summary for the preceding 24 hours returned three error groups, all related to sign-in profile persistence and Prisma `P2002` conflicts. The most recent group reported five occurrences and last appeared on 2026-12-02 at 19:07 UTC. This is an investigation item, not proof of a current incident or an alert delivery.

A grouped Vercel production runtime-log query for the most recent 50 minutes returned two informational records and no error-level group. This short window does not establish continuous monitoring.

A read-only Supabase production unified-log aggregation for the preceding 24 hours returned these counts:

- **Source:** Supavisor; **Records:** 94
- **Source:** PgBouncer; **Records:** 79
- **Source:** Auth; **Records:** 46
- **Source:** Edge; **Records:** 44
- **Source:** Postgres; **Records:** 38
- **Source:** Auth audit; **Records:** 20
- **Source:** Realtime; **Records:** 4
- **Source:** Storage; **Records:** 2

These are source counts only; log contents were not exported. Counts do not establish service health, alert coverage, or successful delivery to an on-call responder.

## 2. Health endpoints

- **Endpoint:** `GET /api/health/live`; **Purpose:** Process liveness; returns a minimal `ok` response when the route can execute; **Dependency coverage:** No external dependency
- **Endpoint:** `GET /api/health`; **Purpose:** Existing readiness probe; **Dependency coverage:** PostgreSQL query only; 3-second acquisition, 2-second transaction and 5-second response limits

The liveness endpoint deliberately does not query the database, Supabase Auth, Storage, Razorpay, or email. It must not be used as a dependency-health signal. The readiness endpoint currently checks only PostgreSQL. It limits transaction acquisition to three seconds, the database transaction to two seconds, and the public response to five seconds; failures return a generic degraded response without exposing database error details.

When readiness returns HTTP 503, look for `[database-readiness]` in the deployment's runtime logs at the time of the request. `outcome=deadline` means the five-second application deadline elapsed. `outcome=probe_error` means the probe rejected first. `transactionStarted` records whether Prisma entered the transaction callback before the failure, and `elapsedMs` covers the entire probe. A failure before the callback can occur during initialization, connection setup, or transaction acquisition. For probe errors, `category` maps recognized top-level driver and Prisma codes to fixed labels. The `transaction` category covers multiple transaction failures, and `unclassified` means the code was absent or unrecognized. Correlate the category and callback timing with pooler metrics before attributing a failure to saturation.

Do not add secrets, project references, connection details, patient identifiers, or raw provider payloads to either response. Liveness is intentionally public and returns no internal diagnostics.

A GitHub Actions workflow, `.github/workflows/production-health-monitor.yml`, is included as a no-cost synthetic monitor. It is merged to the default branch and is configured to check the public liveness and PostgreSQL readiness contracts every 15 minutes; it can also be started manually. Repository run history now proves manual, scheduled, and post-merge executions. The latest checked scheduled and post-merge runs both returned HTTP 200 for liveness and readiness. A failed check produces a failed GitHub Actions run. Each scheduled execution checks both endpoints independently within the existing per-probe deadline, even if the first fails. Successful probes retain their timing evidence; failed probes are summarized together using endpoint names and safe status labels. Any failure still fails the workflow. This distinguishes partial readiness degradation from a failure of both probes without sending diagnostic payloads. Both health endpoints must return a no-store Cache-Control directive for successful probes. The monitor requests no-cache/no-store and rejects a success with a missing no-store directive or a nonzero or invalid Age header. This checks the advertised freshness contract; it cannot establish that every intermediary honors HTTP caching rules. Both endpoints must return HTTP 200 and an application/json media type. A manual workflow failure reached the nominated responder through GitHub and email on 14 December. A scheduled run can have a different notification recipient. The workflow does not send patient data or secrets.

### Initial repository verification — 2026-12-03

- PR #333 is merged at `ae642961d4849d769b204a0328cacf599a5b45e0`. At that revision the readiness endpoint bounded PostgreSQL acquisition (1 second), transaction execution (4 seconds), and the public response (5 seconds).
- PR validation run [47067377509](https://github.com/piuushhh-07/DentalFlow/actions/runs/47067377509) completed successfully, including unit tests, typecheck, lint, Prisma validation, formatting, and build.
- Post-merge master CI run [47076311177](https://github.com/piuushhh-07/DentalFlow/actions/runs/47076311177) completed successfully.
- PR #338 adds unit coverage for liveness/readiness contracts, HTTP failures, incomplete payloads, redirects, request timeouts, and missing monitor configuration. PR CI [47081190902](https://github.com/piuushhh-07/DentalFlow/actions/runs/47081190902) and dependency audit [47081191006](https://github.com/piuushhh-07/DentalFlow/actions/runs/47081191006) passed.
- The production health monitor has one verified manual run: [47062506669](https://github.com/piuushhh-07/DentalFlow/actions/runs/47062506669), successful. No scheduled execution was present in the repository's latest 100 workflow runs at the time of this check.
- PR #339 refreshed the roadmap evidence for PR #337 and #338; its PR CI [47083766294](https://github.com/piuushhh-07/DentalFlow/actions/runs/47083766294) passed. Its post-merge master CI is tracked separately.
- Alert routing, responder acknowledgement, dependency-specific Auth/Storage/payment/job signals, and tabletop rehearsal remain unverified. A successful GitHub Actions run is not proof of alert delivery.

### Evidence refresh — 2026-12-05

- Scheduled run [47521470260](https://github.com/piuushhh-07/DentalFlow/actions/runs/47521470260) returned HTTP 200 for both health endpoints at 12:47 UTC.
- Post-merge monitor [47536960213](https://github.com/piuushhh-07/DentalFlow/actions/runs/47536960213) for PR #362 returned HTTP 200 for both endpoints at 15:34 UTC. Master CI [47536960211](https://github.com/piuushhh-07/DentalFlow/actions/runs/47536960211) passed.
- These successful samples demonstrate execution and point-in-time availability, not uninterrupted availability or verified alert receipt.

### Coverage check on 14 December 2026

At the 15:24 UTC review, the latest visible [scheduled run](https://github.com/piuushhh-07/DentalFlow/actions/runs/49197237858) had returned HTTP 200 for liveness in 2,074 ms and readiness in 2,094 ms at 02:16 UTC. The later [push run](https://github.com/piuushhh-07/DentalFlow/actions/runs/49262828000) passed in 420 ms and 1,642 ms respectively. The [workflow history](https://github.com/piuushhh-07/DentalFlow/actions/workflows/production-health-monitor.yml) showed a gap of over 13 hours since the last visible scheduled check despite the 15-minute schedule. Availability during the gap is unknown.

Triage a missed scheduled check as P2 under the proposed alert policy in section 4. Check Actions run timestamps, event type, cancellations and scheduler availability. Use a separate read-only health sample to assess the application. Verify an independent missed-run signal and escalation path before relying on the schedule. A push, manual run or manual email drill cannot establish cadence.

Both public probes returned fresh HTTP 200 JSON at 15:12 UTC on the [production deployment for PR #510](https://vercel.com/piuushhh-07s-projects/dental-flow/FrUYa7yyT35NQoURHyMuZ4eZ7PjL). At 15:23 UTC the project runtime-error summary for the preceding 24 hours returned no error clusters. A quiet window leaves the earlier sign-in conflict unproven under concurrent load.

### Scheduled-run freshness safeguard

The repository includes a separate hourly cadence workflow,
`.github/workflows/production-monitor-cadence.yml`. It checks the latest
completed scheduled master health-monitor run using the read-only GitHub
Actions API. A missing run, run older than 60 minutes, unsuccessful latest
completion, or unavailable metadata fails the check. Manual and push runs
do not count toward freshness. Output contains only a fixed result label.

This is a same-provider safeguard, not independent monitoring. Both workflows
can be delayed or omitted by GitHub's scheduler. Verify execution and alert
receipt after merging; independent missed-run detection and backup escalation
remain required for launch.

### Cadence incident on 18 December 2026

[Cadence run 50326141210](https://github.com/piuushhh-07/DentalFlow/actions/runs/50326141210)
correctly failed with `stale` because the latest visible scheduled health
check was [run 50283897750](https://github.com/piuushhh-07/DentalFlow/actions/runs/50283897750)
at 11:16 UTC. A separate 15:32 UTC read-only sample returned fresh HTTP 200
for both public liveness and database readiness. That sample is not evidence
of availability during the missing interval.

The health-monitor schedule is offset from the top of the hour to minutes
8, 23, 38 and 53 while preserving the 15-minute interval. Running probes
are no longer cancelled by a later queued trigger. GitHub
[documents that scheduled jobs can be delayed or dropped](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).
The cadence safeguard still fails at the original 60-minute threshold.
Verify consecutive scheduled executions and an acknowledged alert; a
same-provider schedule change is mitigation, not an independent monitor.

## 3. Dependency inventory and required signals

- **Dependency:** Next.js application / Vercel; **Current evidence:** Latest production deployment is READY; runtime error summaries are queryable; **Required monitoring signal:** External HTTP availability, 5xx rate, latency, deployment failure; **Owner:** TBD
- **Dependency:** Supabase Auth; **Current evidence:** Auth and auth-audit log sources exist; **Required monitoring signal:** Auth error rate, elevated sign-in failures, provider availability; **Owner:** TBD
- **Dependency:** Supabase Postgres / pooler; **Current evidence:** Database-only readiness probe; Supavisor, PgBouncer, and Postgres log sources exist; **Required monitoring signal:** Connection saturation, query failures, pool wait/timeout trend; **Owner:** TBD
- **Dependency:** Supabase Storage; **Current evidence:** Storage log source exists; no object-level synthetic check evidenced; **Required monitoring signal:** Upload/download failure rate and private-object access smoke test; **Owner:** TBD
- **Dependency:** Razorpay checkout/webhooks; **Current evidence:** Webhook route exists; no live transaction or alert rehearsal evidenced; **Required monitoring signal:** Signature/processing failures, webhook delivery lag, reconciliation backlog; **Owner:** TBD
- **Dependency:** Scheduled jobs; **Current evidence:** WhatsApp reminder route exists; `vercel.json` currently declares no cron schedule; **Required monitoring signal:** Last-success timestamp, execution failures, overdue-job alert; **Owner:** TBD
- **Dependency:** Email delivery; **Current evidence:** No production email provider or delivery workflow verified in this audit; **Required monitoring signal:** Provider rejection/bounce/failure rate, if email is enabled; **Owner:** TBD

WhatsApp reminders remain deferred. Do not enable the existing cron route or add a schedule as part of this task.

The MFA-protected, audited platform overview includes aggregate counts of
failed webhook events, pending events at least five minutes old, expired
processing leases and processing records without a lease timestamp. Counts
are based only on stored events and use the worker's five-minute lease
duration. Query errors display unavailable rather than zero. No event
payloads or identifiers are displayed, and the report performs no retries
or status changes. This manual view is not automated alert delivery or
evidence that Razorpay delivered all expected events.

## 4. Alert policy proposal — not yet configured

Use the following as starting thresholds for an approved monitoring provider. Tune them against real traffic before treating them as service-level objectives.

- **Signal:** Public application availability; **Initial trigger:** Two consecutive failed probes over five minutes; **Severity:** P1
- **Signal:** HTTP 5xx rate; **Initial trigger:** Above 5% for five minutes with a minimum request volume; **Severity:** P1
- **Signal:** Application latency; **Initial trigger:** p95 above 2 seconds for ten minutes; **Severity:** P2
- **Signal:** Database connectivity; **Initial trigger:** Readiness probe fails for two consecutive checks; **Severity:** P1
- **Signal:** Database pool saturation; **Initial trigger:** Above 80% for five minutes, if a trustworthy metric is available; **Severity:** P2
- **Signal:** Auth failures; **Initial trigger:** Sustained unexpected failure increase, excluding expected invalid credentials; **Severity:** P2
- **Signal:** Storage operations; **Initial trigger:** Sustained server-side upload/download failures; **Severity:** P2
- **Signal:** Razorpay webhook processing; **Initial trigger:** Repeated 5xx responses or a growing unprocessed-event backlog; **Severity:** P1
- **Signal:** Scheduled job; **Initial trigger:** Missed expected run or repeated failed executions; **Severity:** P2

Alert only on aggregated, low-cardinality signals. Never include email addresses, patient or clinic IDs, document paths, authorization headers, payment identifiers, request bodies, or full exception payloads in notification text.

**Provider and routing status:** No monitoring provider, paid add-on, alert destination, or responder address was configured or changed during this audit. The owner acted as first responder for the manual drill below. Standing coverage, backup routing and escalation hours remain open.

### Guarded synthetic notification drill

The separate `.github/workflows/production-alert-drill.yml` workflow is manual-only, defaults to no execution, and permits the drill only on master after explicit confirmation. It intentionally fails a clearly labeled synthetic job without calling production, loading application code, accessing secrets, or modifying data. It is not a required PR check or an availability incident.

1. Confirm the intended primary responder and their GitHub Actions failure-notification settings. Agree on a test window.
2. Open Actions, select **Synthetic production alert drill**, choose master, and explicitly enable `confirm_drill`.
3. Confirm the expected failed synthetic run and ask the intended responder to acknowledge receipt through the approved support channel.
4. Record the run URL, dispatch time, receipt time, acknowledgement time, and responder role. Do not record private contact information or credentials.
5. If no notification arrives, record delivery as unverified and correct routing before repeating the drill.

### Verified drill on 14 December 2026

The owner approved one manual test as first responder. [Drill #1](https://github.com/piuushhh-07/DentalFlow/actions/runs/49261624351) ran on master at `82c91a5`. All times below are UTC.

| Time                     | Evidence                                                                                            |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| 10:07:55                 | Manual dispatch submitted once. The expected failure occurred at the step `Emit synthetic failure`. |
| 10:08:24                 | The receiving email server recorded delivery to the inbox. The message linked to this exact run.    |
| 10:08:28                 | The GitHub notification for the same run appeared in the repository's CI activity inbox.            |
| 10:11 (minute precision) | The owner acknowledged both alerts in the launch conversation.                                      |

No production requests or configuration changes were part of this drill. Separate read-only checks at 10:10 UTC returned fresh HTTP 200 JSON for both public probes, including database readiness. The exercise covers the manual actor's existing notification route only. Confirm the scheduled monitor's recipient, backup coverage, support hours and escalation procedure separately.

## 5. Incident severity and response

- **Severity:** P1 — Critical; **Example:** Application unavailable, broad sign-in outage, database unavailable, suspected data exposure, or payment processing broadly broken; **Initial response:** Acknowledge immediately; incident lead coordinates technical response and clinic communication
- **Severity:** P2 — High; **Example:** Major feature degraded, Storage failures, repeated webhook/job failures, or sustained latency; **Initial response:** Acknowledge within the agreed support window; assign an owner and workaround
- **Severity:** P3 — Normal; **Example:** Isolated non-critical defect with a safe workaround; **Initial response:** Track in the issue queue and communicate in the normal support window

The response targets above are severity guidance, not staffed service-level commitments. Before launch, the owner must publish support hours, an intake channel, primary and backup responders, and acknowledgement targets. Until then, coverage is **UNASSIGNED**; do not advertise 24/7 support or a guaranteed response time.

### Support intake and triage record

Use the following minimum fields in the approved support system. Do not use public issue titles, chat channels, or monitoring labels to store patient details.

- **Field:** Case reference; **Required content:** Random support ticket reference; no patient or clinic name
- **Field:** Received; **Required content:** Timestamp with timezone and intake channel
- **Field:** Reporter; **Required content:** Authorized clinic contact reference held in the restricted support system
- **Field:** Scope; **Required content:** Affected module and whether one clinic or multiple clinics are impacted
- **Field:** Severity; **Required content:** P1, P2, or P3 with a short operational reason
- **Field:** Evidence; **Required content:** Deployment ID, request/correlation ID, sanitized error class, and time window
- **Field:** Owner; **Required content:** Incident lead and technical responder; explicitly record if unassigned
- **Field:** Next update; **Required content:** Timestamp and communication owner
- **Field:** Resolution; **Required content:** Recovery action, verification performed, and follow-up issue

**Intake workflow (proposed; not yet staffed):**

1. Receive the report through an owner-approved support channel and issue a case reference.
2. Verify that the reporter is an authorized clinic contact before discussing clinic-specific information.
3. Capture operational metadata only. If patient information is sent unsolicited, do not copy it into engineering tickets or monitoring; follow the restricted-data handling process.
4. Classify severity using the table above and identify whether other clinics may be affected.
5. Assign an incident lead and technical owner. If no responder is available, record the coverage gap and escalate to the accountable product owner; do not imply that a response team is staffed.
6. Acknowledge the report and give the next-update time using the approved support process.
7. Close only after a documented verification and a clinic-safe resolution update.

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

## 6. Release and recovery tabletop procedure

This is a **paper exercise only**. It must use a synthetic scenario, fabricated request/deployment references, and no production traffic changes. It does not prove alert delivery or a working rollback. Record an actual rehearsal only after participants, date, and approved environment are confirmed.

### Scenario and injects

1. **Detection:** Facilitator announces that two synthetic liveness probes failed. Participants identify the service, severity, incident lead, and evidence needed. No real endpoint is intentionally disrupted.
2. **Scope:** Facilitator provides a fabricated deployment ID and aggregate 5xx trend. Participants decide whether impact is broad or limited and list what additional evidence is required.
3. **Decision:** Participants compare a hypothetical current deployment with a hypothetical last-known-good deployment. They state the rollback versus forward-fix decision and identify who must approve any real production action.
4. **Recovery verification:** Participants list safe checks: liveness, database readiness, synthetic owner sign-in, patient directory read, appointment read, and payment/claim read-only state. No real patient record or payment is touched.
5. **Communications:** Participants draft a clinic update with verified scope, workaround, and next-update time. They must remove unverified claims and cross-clinic information.
6. **Closeout:** Facilitator records decisions, missing evidence, assigned actions, and due dates. Any missing owner or responder is recorded as a gap, not silently assigned.

### Paper exercise on 14 December 2026

The project owner accepted the incident lead role for this exercise at approximately 10:23 UTC (15:53 IST). The development assistant facilitated it. There was no outage, deployment, database operation or clinic communication. The [manual alert drill](#verified-drill-on-14-december-2026) was a separate exercise.

**Scenario.** Two simulated health checks failed and 30% of requests returned errors after a code-only release. Treat this as a possible P1 pending the time window, request volume, route breakdown and dependency checks. No individual clinic impact was established. For this example, call the new build `paper-build-B` and the healthy prior build `paper-build-A`. Both work with the unchanged database.

**Decision.** The owner chose to roll back the code, verify access and billing, then update clinics. Any real traffic change still requires explicit approval. Before proceeding, compare revisions and confirm compatibility with the deployed schema and in-flight jobs. If those assumptions fail, stop the rollback and assess a forward fix with the incident lead.

**Proposed verification.** In an approved isolated environment, require fresh successful liveness and readiness responses, falling error rates, synthetic owner sign-in and tenant-scoped reads of the directory, appointments, payments and claims. Compare the subscription state with the provider and check for duplicates or delayed webhooks without retrying a payment. Stop if any result diverges. No check in this paragraph was executed as part of the paper exercise.

**Draft clinic update for review only**

> We are investigating intermittent errors when opening DentalFlow. If a payment appears pending, please avoid submitting it again while we check its status. We will provide another update within 30 minutes.

**Closeout.** The decision was rehearsed. Before paid onboarding, the owner needs to confirm a backup responder, review the draft and escalation timing, and assign an operator for a timed isolated rollback and recovery check. Those roles and the execution date remain open. This exercise supplies no measured recovery time or evidence of scheduled alert delivery.

## 7. Outstanding owner actions

- Select a monitoring provider that fits the approved budget; confirm what the current Vercel plan actually includes.
- Confirm permanent on-call assignments, backup responders and destinations.
- Verify routing for the scheduled production monitor and dependency alerts. Keep the manual drill separate from scheduled delivery evidence.
- Add dependency-specific checks only where the provider endpoint and safe timeout behavior are documented.
- Establish support intake, response hours, and clinic escalation contacts.
- Verify the missed-run alert independently, review the clinic update and exercise the rollback in an approved isolated environment.
- Check concurrent synthetic sign-in against the earlier profile persistence `P2002` case.

Keep [issue #326](https://github.com/piuushhh-07/DentalFlow/issues/326) open for scheduled coverage, dependency signals, escalation, support intake and recovery verification.

## 8. Independent host heartbeat — installable, not yet configured

On an owner-approved, separately managed Linux host with Node 24, install
the reviewed `production-health-monitor.mjs` and
`independent-health-heartbeat.mjs` together under a read-only directory
such as `/opt/dentalflow`. Run them as a dedicated unprivileged monitor
user. Provision a private writable heartbeat directory for that user
(for example, `/var/lib/dentalflow-monitor` with mode 0700). Do not use a
directory shared with application users or backups.

Example entries for the dedicated user's crontab:

```cron
*/5 * * * * PRODUCTION_BASE_URL=https://dental-flow-brown.vercel.app DENTALFLOW_HEARTBEAT_FILE=/var/lib/dentalflow-monitor/success.json /usr/bin/timeout 30s /usr/bin/node /opt/dentalflow/independent-health-heartbeat.mjs probe
2-57/5 * * * * DENTALFLOW_HEARTBEAT_FILE=/var/lib/dentalflow-monitor/success.json /usr/bin/timeout 5s /usr/bin/node /opt/dentalflow/independent-health-heartbeat.mjs watch
```

Verify the executable paths and set up exit-status escalation with the
approved supervisor; cron alone does not supply an acknowledged alert
route. The probe performs only two public GET requests to its fixed
reviewed production origin. It writes an atomic, private success
timestamp only after both health contracts pass. It exits unsuccessfully
on a failed probe or failed marker write. The separate watch command
exits unsuccessfully if the marker is absent, invalid, future-dated or
older than ten minutes. The marker is local operational metadata only.

Before enabling standby or claiming coverage, verify each of these cases
in a private test directory using an isolated synthetic probe:

- Both contracts succeed; watch returns healthy.
- One contract fails; probe returns failure and the earlier marker is
  unchanged.
- The marker becomes stale or is unavailable; watch returns failure.
- The owner and backup responder acknowledge both failure and missing
  heartbeat notifications, with timestamps and the associated check.
- A separately managed supervisor notices loss of the monitor host
  itself (the two local cron entries cannot detect their own host outage).

Keep the GitHub cadence safeguard active. This implementation is an
installable independent check relative to GitHub scheduling; without a
stable external host, off-host supervision and acknowledged delivery, it
does not close the monitoring gate or establish a service-level
commitment. Do not enable production mutations, synthetic payments or
patient-data access from the monitor.

The repository unit tests exercise failure, stale and invalid markers in a
temporary directory with synthetic probes. No external host has been
provisioned and no new production setting has been changed.
