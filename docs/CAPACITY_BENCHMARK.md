# Isolated tenant query benchmark

The synthetic benchmark uses a fresh PostgreSQL 17 service on a GitHub Actions
runner, the committed Prisma schema and real SQL reads. It does not connect to
Supabase, production or staging, and does not load patient data or credentials.

The workload grows cumulatively through 10, 100, 1,000 and 10,000 synthetic
clinics, with 20 patients and 10 appointments per clinic. Each stage performs
at least 128 operations (or one per clinic, whichever is greater) across eight
workers and a four-connection pool. Each operation checks a tenant-scoped
directory query, day calendar query and negative cross-tenant patient and
appointment lookups. It records measured p95 and p99 elapsed operation time
(including acquisition), p95 and p99 pool acquisition time, operations per
second, concurrency, completed operations, errors and error fraction. Any error or unexpected row fails the run; the next
stage is not started. Initial stop thresholds are 2,000 ms operation p95 and
1,000 ms pool-wait p95; these are synthetic safety thresholds, not a customer SLA.

After each successful stage, a separate sample runs all four queries with
`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`. The benchmark verifies actual row
counts and prints the plan tree, index names, execution time in milliseconds
and shared block hits and reads. SQL, predicates and fixture IDs are excluded.
These warm samples are outside the timed workload and represent one clinic per
stage. A sequential scan on a small fixture alone does not justify a new index.

Run the Synthetic tenant benchmark workflow or review the PR check. Its
database is disposable and must start empty. Never run it against a hosted
target. The fixed fixture database and credentials are not production secrets.

This is a narrow query benchmark, not a full application load test. It uses
schema-derived indexes, not every migration-only index, RLS or provider service.
It does not measure write contention, network overhead, auth, billing, storage,
actual application handlers or hosted cost. Passing does not
establish supported clinic capacity. Keep launch gate 17 open until realistic
isolated application workloads and hosted cost/latency evidence are reviewed.
