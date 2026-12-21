# DentalFlow infrastructure scaling plan

No paid infrastructure was purchased or activated.

## Current evidence

- Vercel production project uses the `hnd1` region configuration in source.
- Supabase production/staging inventory has been reviewed in earlier
  operational documentation.
- Database, liveness and readiness behavior is bounded but not hosted-load
  tested.
- Synthetic SQL benchmarks cover 10, 100, 1,000 and 10,000 clinic workloads,
  but do not prove production capacity or cost.

## Recommended staged sizing

| Scale          | Initial target                                         | Upgrade trigger                                 |
| -------------- | ------------------------------------------------------ | ----------------------------------------------- |
| 10 clinics     | Existing included-free or low-cost tier, if compatible | Sustained pool saturation or backup gap         |
| 50 clinics     | Vercel base Pro-equivalent only if usage requires it   | Latency, concurrency or environment constraints |
| 100 clinics    | Dedicated pooler sizing and Supabase paid backup tier  | RPO > 1 hour or pool waits                      |
| 500 clinics    | Compute/pooler and observability review                | Sustained p95 > 2 seconds or error growth       |
| 1,000 clinics  | Separate read/pool/queue planning                      | Saturation, lock waits or cost thresholds       |
| 10,000 clinics | Architecture and capacity redesign                     | Verified load data only; no guaranteed tier     |

Exact INR pricing requires a current provider quote and owner-approved account
region and usage. No provider pricing is claimed here.

## Upgrade triggers

- Database active connections or pool waits exceed safe thresholds.
- p95 API latency exceeds 2 seconds for 10 minutes.
- HTTP 5xx exceeds 5% for five minutes.
- Backup/PITR cannot meet RPO/retention objectives.
- Storage and Auth provider limits are approached.
- Verified webhook backlog or job latency grows continuously.

## Rollback

Keep the current deployment, schema and environment configuration until a
reviewed migration/rollback rehearsal passes. Database and application
rollback must be isolated and owner-approved.
