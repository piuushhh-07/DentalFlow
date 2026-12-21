# DentalFlow monitoring and incident readiness report

## Current implementation

- Public liveness endpoint.
- PostgreSQL readiness endpoint.
- Production health GitHub workflow.
- Separate production cadence safeguard with bounded GitHub API retries.
- Synthetic alert drill workflow.
- Platform-admin stored webhook and notification backlog counts.
- Incident runbook and manual recovery procedures.

## Verified

- 23/23 production health and cadence unit tests pass.
- A successful production health scheduled run is historically recorded.
- A manual alert drill was acknowledged in earlier evidence.
- Cadence correctly detects stale and unsuccessful scheduled evidence.

## Not verified

- Consecutive hosted scheduled health runs after the latest merge.
- Independent uptime monitoring.
- Backup freshness alerting.
- Auth, Storage and Razorpay dependency-specific alerting.
- Primary/backup responder escalation.
- Scheduled alert delivery and acknowledgement.
- Database pool saturation and cost metrics.
- Actual incident restoration times.

## Incident actions

| Incident           | Detection                  | Immediate action                                       |
| ------------------ | -------------------------- | ------------------------------------------------------ |
| Application outage | External probe / 5xx       | Stop deploy, verify liveness and rollback              |
| Database outage    | Readiness and pool signals | Check pooler, application deadline and restore plan    |
| Payment failure    | Signed webhook/backlog     | Stop retries if uncertain, reconcile and escalate      |
| Auth outage        | Auth error signal          | Preserve sessions, verify provider status and rollback |
| Storage outage     | Private-object smoke/test  | Restrict exports, verify object history                |
| Security incident  | Audit and anomaly review   | Revoke sessions/grants and preserve evidence           |
| Failed deployment  | CI/Vercel status           | Roll back to last known-ready revision                 |

## Launch gate

No-GO until scheduled alert receipt and backup responder coverage are observed
and acknowledged by the accountable owner. GitHub scheduled workflows alone
are not independent monitoring.
