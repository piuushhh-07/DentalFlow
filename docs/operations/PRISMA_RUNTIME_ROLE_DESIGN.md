# Prisma Runtime Database Role — Design Gate

**Status:** Design-only; no database or environment changes authorized by this document.  
**Scope:** Staging first. Production remains out of scope until staging evidence and explicit approval exist.

## Decision

Do not replace the current Prisma connection role with a newly created ordinary PostgreSQL role yet.

The staging diagnostic currently connects using the privileged `STAGING_DATABASE_URL` secret. It is not evidence of the Vercel application's actual runtime connection. The workflow explicitly accepts only the staging project's `postgres` login and supported direct port 5432, so its observed `current_user = postgres` is expected.

The application Prisma client in `src/lib/db/prisma-client.ts` reads `DATABASE_URL`. The current production Vercel environment has a production `DATABASE_URL` and `DIRECT_URL`; the values are intentionally not inspected or disclosed here. The deployed role still needs a safe, read-only identity diagnostic through the actual runtime connection path.

## Evidence and implications

1. The staging project has a login role named `postgres` with `rolbypassrls = true`, and it is a member of several privileged roles. It is not a superuser, but it bypasses row-level security.
2. All 69 inspected public tables have RLS enabled; none have FORCE ROW LEVEL SECURITY.
3. Most operational tables have no RLS policies. The three billing tables have narrow authenticated policies, and the insurance Storage policies are separate from Prisma table access.
4. Existing application design intentionally uses server-side Prisma for clinic data and server-side membership/role checks (`requireClinicMembership` / `requireClinicRole`). Supabase Auth and Storage are separate access paths.
5. The tenant-isolation inventory explicitly says that RLS being enabled is not proof of isolation and that the actual runtime role, Data API grants, raw SQL, Server Actions, page loaders, RPCs, and Storage paths still require review.

Consequently, changing Prisma to a normal `NOBYPASSRLS` role without first adding and proving appropriate policies would cause RLS-enabled tables with no matching policies to reject reads and writes. Conversely, granting a new role `BYPASSRLS` would not provide database-enforced tenant isolation. Neither shortcut is an acceptable security fix.

## Required design work before creating a role

### A. Establish the actual connection identity

- Add a read-only diagnostic that uses the same `DATABASE_URL` value and connection factory as the deployed application, without printing the URL, username, host, password, or certificate.
- Report only `current_user`, `session_user`, `rolsuper`, `rolbypassrls`, `rolinherit`, and effective membership/privilege booleans.
- Run it in staging first. Do not copy production credentials into GitHub Actions or print secret values.
- Keep `DIRECT_URL` reserved for migration tooling; do not infer runtime identity from it.

### B. Choose and prove one database enforcement model

**Option 1 — PostgreSQL-enforced tenant RLS (preferred security target):**

- Define a trusted transaction-scoped clinic context. The context must be set only by server code after authenticating the user and resolving active membership; caller-provided clinic IDs are never trusted.
- Ensure every Prisma operation that touches tenant-owned rows runs inside a transaction carrying that context. Audit nested writes, interactive/batch transactions, raw SQL, background jobs, webhooks, cron work, onboarding, and multi-clinic workflows.
- Add restrictive policies to every tenant-owned table, including linked-record consistency where a simple `clinic_id` predicate is insufficient.
- Use a non-superuser, non-owner, `NOBYPASSRLS` runtime role and consider FORCE ROW LEVEL SECURITY only after ownership and migration behavior are understood.
- Prove two-clinic read/write denial and same-clinic success with the exact role and connection path used by the app. Test missing, malformed, stale, and switched clinic context.

**Option 2 — Application-enforced isolation with a constrained database role (interim only):**

- Document explicitly that database RLS is not the tenant boundary for Prisma.
- Create a dedicated login role with no superuser, no role membership escalation, no ownership, no schema creation, and no broad administrative privileges. Grant only the table/sequence/function privileges required by the app.
- This role would still need an RLS bypass mechanism or policies for all accessed RLS-enabled tables. A blanket `BYPASSRLS` role must not be represented as database-enforced tenant isolation.
- Keep all Prisma access behind audited server-side authorization/repository boundaries and complete the action, loader, route, raw SQL, Storage, and two-clinic test inventories.
- Treat this as a risk-managed interim model, not equivalent to Option 1.

The team must select and document the model before implementing grants or policies. Do not mix partial versions of both models.

## Safe implementation sequence

1. Finish the read-only runtime identity diagnostic in staging.
2. Inventory every Prisma model/table, sequence, database function, and raw SQL operation used by runtime code; classify runtime, migration, and administrative needs separately.
3. Complete tenant access surface reviews using `docs/TENANT_ISOLATION_AUDIT_INVENTORY.md`, `docs/TENANT_ACCESS_SURFACE_CATALOG.md`, `docs/TENANT_PAGE_LOADER_INVENTORY.md`, and `docs/TENANT_RAW_SQL_INVENTORY.md`.
4. Write and review a complete grant/policy matrix. Include billing and Storage dependencies; do not infer privileges from table ownership.
5. Implement changes in a disposable Supabase project and run the guarded integration suite with two synthetic clinics and users.
6. Deploy to staging only after review and explicit approval. Verify normal clinic workflows, tenant-denial cases, scheduled jobs, webhooks, and migrations.
7. Change the staging runtime secret only after staging acceptance. Keep migration credentials separate.
8. Production changes require a separate review, backup/rollback plan, explicit approval, and post-change verification.

## Explicit prohibitions

- Do not apply pending billing or insurance migrations as part of this work.
- Do not create/alter roles, grant/revoke privileges, alter RLS policies, or change `DATABASE_URL` / `DIRECT_URL` without explicit approval.
- Do not expose the `private` schema through the Supabase Data API.
- Do not place database URLs, passwords, JWTs, service-role keys, or certificates in logs, commits, issue text, or diagnostic output.
- Do not claim tenant isolation is certified based solely on RLS being enabled or on static source inspection.

## Hosted evidence — 18 December 2026 IST

[Staging configured-role audit #5](https://github.com/piuushhh-07/DentalFlow/actions/runs/50251849925)
passed at master `1f71908` over verified TLS. The configured migration role
was `postgres`, with RLS bypass and all 15 inspected billing table/privilege
pairs granted. This confirms the privileged migration connection, not the
application runtime identity.

The new **Staging application runtime identity** workflow is read-only and
does not fall back to the migration URL. It requires the separately reviewed
staging application's `DATABASE_URL` in the protected staging environment as
`STAGING_RUNTIME_DATABASE_URL`. Do not configure that secret without owner
approval of the credential placement. No production URL is permitted.
The diagnostic uses the application's shared TLS connection-option factory
and a read-only PostgreSQL transaction; it emits only role and privilege
booleans, not connection details or database rows. A successful run is an
identity observation, not proof of tenant isolation or least privilege.

## Current status

The staging migration-role observation and separate runtime diagnostic do not change databases, application runtime, migrations, or environment variables. The reviewed runtime URL is not yet configured or verified by this workflow.
