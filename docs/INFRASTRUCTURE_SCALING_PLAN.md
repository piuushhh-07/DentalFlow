# DentalFlow infrastructure scaling plan

No paid infrastructure was purchased or activated.

## Current evidence

- `vercel.json` sets Vercel Functions to `hnd1` (Tokyo). The deployed
  function region still needs confirmation in the Vercel deployment summary.
- The hosted Supabase project regions are not available in local evidence and
  must be confirmed in each project's dashboard.
- Database, liveness and readiness behavior is bounded but not hosted-load
  tested.
- Synthetic SQL benchmarks cover 10, 100, 1,000 and 10,000 clinic workloads,
  but do not prove production capacity or cost.

Supabase documents that a project's selected region determines primary data
location and cannot be changed in place. Vercel maps `hnd1` to Tokyo;
Supabase's `ap-northeast-1` is also Tokyo, while `ap-south-1` is Mumbai and
Vercel's `bom1` is Mumbai. Therefore, the source configuration is region-aligned
only if the hosted Supabase project is in Tokyo. Confirm the actual project
region and applicable residency requirements before deployment. Do not change
the region based only on this source mapping.

## Published baseline pricing (checked 21 December 2026)

This reference case assumes one Vercel Pro developer seat, one Supabase Pro
organization, and one Micro-compute Supabase project. Supabase's Pro plan
includes $10/month in compute credits, which covers one Micro instance.

| Component                                                      | Published USD/month | INR reference/month |
| -------------------------------------------------------------- | ------------------- | ------------------- |
| Vercel Pro, one developer seat                                 | $20                 | ₹1,847.60           |
| Supabase Pro, including one Micro project after compute credit | $25                 | ₹2,309.50           |
| **Reference subtotal**                                         | **$45**             | **₹4,157.10**       |
| Optional Supabase PITR, 7-day retention                        | +$100               | +₹9,238.00          |
| **Reference subtotal with PITR**                               | **$145**            | **₹13,395.10**      |

INR figures use the USD/INR rate of 92.38 published by the
[Frankfurter reference-rate API](https://api.frankfurter.dev/v1/2026-12-21?from=USD&to=INR)
for 21 December 2026. This is a planning conversion, not the exchange rate
charged by either provider. Estimates exclude taxes, card/bank FX fees,
additional Vercel developer seats, usage over plan allowances, storage and
egress overages, optional observability, custom domains, and backup/object
storage beyond the stated product allowances. Provider invoices and the
owner's approved billing region take precedence.

Sources: [Vercel pricing](https://vercel.com/pricing),
[Supabase pricing](https://supabase.com/pricing),
[Supabase backup and PITR documentation](https://supabase.com/docs/guides/platform/backups),
[Vercel region mapping](https://vercel.com/docs/regions), and
[Supabase region and data-residency documentation](https://supabase.com/docs/guides/platform/regions).

Supabase Pro includes daily database backups retained for 7 days; those
backups do not include Storage API objects. The optional PITR estimate is a
separate add-on and does not replace the required encrypted off-site backup
and isolated recovery evidence.

These are only fixed-price reference components, not clinic-count forecasts.
For 10, 50, 100, 500, 1,000, or 10,000 clinics, no total monthly estimate or
capacity claim is supported until representative per-clinic usage, hosted load,
database region, bandwidth, storage, and job volumes are measured. Synthetic
SQL benchmark counts are not billable usage estimates.

## Recommended staged sizing

| Scale          | Initial target                                         | Upgrade trigger                                 |
| -------------- | ------------------------------------------------------ | ----------------------------------------------- |
| 10 clinics     | Existing included-free or low-cost tier, if compatible | Sustained pool saturation or backup gap         |
| 50 clinics     | Vercel base Pro-equivalent only if usage requires it   | Latency, concurrency or environment constraints |
| 100 clinics    | Dedicated pooler sizing and Supabase paid backup tier  | RPO > 1 hour or pool waits                      |
| 500 clinics    | Compute/pooler and observability review                | Sustained p95 > 2 seconds or error growth       |
| 1,000 clinics  | Separate read/pool/queue planning                      | Saturation, lock waits or cost thresholds       |
| 10,000 clinics | Architecture and capacity redesign                     | Verified load data only; no guaranteed tier     |

Re-check provider prices and the conversion rate before any purchase. No
infrastructure purchase or upgrade is authorized by this planning estimate.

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
