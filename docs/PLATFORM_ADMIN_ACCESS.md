# Platform administrator access foundation

The protected platform-admin route is a read-only aggregate overview. It does
not expose individual clinic records or execute administrative mutations. Tenant access rules
remain unchanged. The separate operator grant table is server-only.

The server checks a separately configured allowlist of exact Auth user UUIDs
and an explicit disabled-by-default flag. It verifies the user through
Supabase Auth and validates matching signed claims with aal2, authenticated
role, confirmed email and non-anonymous identity. Clinic OWNER and STAFF
roles and user-editable metadata cannot grant platform access. A malformed
allowlist, provider error or identity mismatch fails closed.

Before activation:

- Use separate, dedicated operator accounts. Do not grant platform access
  to ordinary clinic accounts or use a shared account.
- Complete the MFA enrollment and challenge workflow in the application;
  the current increment checks AAL2 but does not implement enrollment or
  challenge screens. Keep the flag disabled.
- Review durable grant provisioning and security audit evidence before
  allowing platform data access. Do not rely on token metadata as a grant.
- Test hosted anonymous, clinic owner, staff, allowlisted AAL1, allowlisted
  AAL2, mismatched, expired and revoked sessions using synthetic accounts.
- Review factor lifecycle, session revocation and emergency disable
  procedures. Revoking the database grant blocks subsequent requests; removing
  an allowlisted ID requires deployment of the revised config.
- Independently authorize every future platform loader and mutation.
  Provide aggregate-only views initially, no impersonation, no clinical
  records and no unrestricted account or billing changes.

This is a foundation, not a completed platform role-management system.
No account was created, no MFA factor enrolled, no environment configured
and no production access enabled.

## Durable read-only permission

Every request must pass both the verified identity/MFA gate and a fresh
database lookup of the exact operator grant. The only supported role is
VIEWER, with explicit VIEW_OVERVIEW and VIEW_CLINIC_DIRECTORY permissions. The migration enables
RLS without API policies and revokes all API-role table privileges.
No client-facing grant or revocation endpoint exists. Provisioning and
revocation require a separately approved privileged database operation.
No grant is seeded. The runtime database role must be reviewed for
read-only access to this table before activation. Revocation affects
subsequent requests, not work already in progress.

The guarded disposable integration suite exercises missing grants,
successful lookup, browser denial and immediate subsequent denial after
revocation. Hosted migration, audit controls, dedicated operator identity
and MFA acceptance are still required. Do not enable the feature.

## Aggregate overview

The guarded loader authorizes VIEW_OVERVIEW before performing the fixed
aggregate-only query in overview-repository.ts. It counts existing clinics
once, taking the latest stored subscription by createdAt and id. The
NO_SUBSCRIPTION bucket covers clinics without a record. These stored
statuses are not entitlement checks, current provider confirmation,
trial eligibility, MRR or verified payments. Synthetic clinics may be
included. No identifiers or contact or clinical data are returned.
The query is an intentional cross-tenant aggregate exception, not a
clinic-scoped loader. Benchmark its query plan and runtime before scaling.
Access remains disabled until the audit, MFA and runtime-role acceptance
gates are met.

## Restricted clinic directory

The separate directory route remains disabled by default through
DENTALFLOW_PLATFORM_CLINIC_DIRECTORY_ENABLED, in addition to the global
operator gate. It authorizes each load separately. Only clinic ID, name,
registration date and latest stored status are selected. IDs are used
for list keys, not links into tenant workspaces. No contact fields,
patient data, impersonation, writes or exports are available.

Search is literal and parameterized, limited to 80 characters. Status
filters are allowlisted; stable ordering and 25-row pages are bounded
to 1,000 pages. Search terms are in URLs, so operators must not enter
patient data; review request logging and retention before activation.
Benchmark the directory query and replace bounded offset pagination
with a cursor if needed. The viewer role now permits both read-only
operations, subject to the separate directory flag. Audit controls,
operator MFA and hosted authorization acceptance remain prerequisites
for either flag. No hosted configuration was changed.
