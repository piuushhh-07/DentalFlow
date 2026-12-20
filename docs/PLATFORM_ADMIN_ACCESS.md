# Platform administrator access

Operator access is off by default. The dedicated entry at `/platform-admin/sign-in` uses Supabase Auth with an HTTP-only cookie limited to the platform path. Clinic and patient sessions are separate. The sign-in page offers no account creation. A first factor may only initiate authenticator setup or a challenge. Platform pages and support actions retain their own permission and audit checks.

The server checks a separately configured allowlist of exact Auth user UUIDs
and an explicit disabled-by-default flag. It verifies the user through
Supabase Auth and validates matching signed claims with aal2, authenticated
role, confirmed email and non-anonymous identity. Clinic OWNER and STAFF
roles and user-editable metadata cannot grant platform access. A malformed
allowlist, provider error or identity mismatch fails closed.

Before activation:

- Use separate, dedicated operator accounts. Do not grant platform access
  to ordinary clinic accounts or use a shared account.
- Confirm TOTP enrollment and verification are available in the isolated target. Verify that a granted account can pair its authenticator, sign out and complete a new challenge. Keep production disabled until hosted acceptance.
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

## Sign-in and recovery

1. In the disposable suite, a synthetic account signs in without a grant and must be refused. With a dedicated VIEWER grant it can pair a TOTP app. A password alone must fail at the overview. The browser signs out, verifies a fresh code and loses access when the grant is revoked. Only the isolated CI stack enables TOTP in this repository. Never push its local configuration to a hosted project.
2. In an approved isolated hosted environment, verify a confirmed, dedicated identity, an exact allowlist match and a current role. Active clinic members must be refused even if granted an operator role. Use separate accounts for clinic work. VIEWER enters the overview. SUPPORT_AGENT requires the additional support allowlist and enters the support queue. Test role changes, grant removal and audit insert failures. Confirm private responses, no session crossover and absence of factor material in logs, traces and recordings.
3. Pair the operator's authenticator in private. Never transmit or record a QR image, setup key, code, cookie or password. Sign out and sign in again. An existing verified factor must require a challenge and cannot be replaced by starting enrollment. Confirm the server checks AAL2 and audits access before displaying any data. Verify that signing out leaves the clinic session untouched.
4. For lost devices, interrupted enrollment or suspected compromise, immediately suspend the grant and revoke Auth sessions through the authorized incident process. Verify the operator independently using the pre-established owner channel and record the incident without secret material. Require a second authorized reviewer before privileged factor removal. Never use a clinic role, password reset or allowlist edit as a second factor. Keep access suspended until the reviewed account recovery and controlled re-enrollment can proceed. If identity cannot be established, leave access disabled.
5. After supervised recovery, test denial of the old session, review audit history, obtain authorization for the least-privileged grant and test a fresh sign-in. Record the result and reviewer. Disable access again on any uncertainty. No self-service bypass, automated grant or privileged recovery API is supplied.

## Durable permission

Every request must pass both the verified identity/MFA gate and a fresh
database lookup of the exact operator grant. VIEWER grants read-only access subject to per-page controls. SUPPORT_AGENT permissions are restricted to the support queue and separately enabled ticket transitions. The migration enables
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
filters and rolling registration windows (7, 30 or 90 days) are allowlisted;
stable ordering and 25-row pages are bounded
to 1,000 pages. Search terms are in URLs, so operators must not enter
patient data; review request logging and retention before activation.
Benchmark the directory query and replace bounded offset pagination
with a cursor if needed. The viewer role now permits both read-only
operations, subject to the separate directory flag. Audit controls,
operator MFA and hosted authorization acceptance remain prerequisites
for either flag. No hosted configuration was changed.

## Clinic suspension and reactivation

The private clinic access transition ledger records the clinic, operator,
monotonic version, previous and next suspension state, controlled reason
code and timestamp. It contains no clinical data or billing changes. An empty
ledger represents no administrative restriction; the latest transition is
the only source of current state and history is append-only.

The directory shows current access state. Mutation controls require both the
global AAL2 platform-admin gate and the separate
`DENTALFLOW_PLATFORM_CLINIC_ACCESS_ENABLED=true` feature flag. The
`DENTALFLOW_PLATFORM_CLINIC_ACCESS_USER_IDS` list must be a non-empty subset
of `DENTALFLOW_PLATFORM_ADMIN_USER_IDS`. The actor must also have a current
durable `VIEWER` grant and no active clinic membership. The action records
`MANAGE_CLINIC_ACCESS` authorization before changing access, then rechecks
and locks the grant and clinic in one transaction. It requires explicit
confirmation, a fixed reason code, and the expected current version/state;
it appends exactly one transition or returns a stale/denied result.

Suspension is enforced by clinic membership authorization, public booking,
patient portal record queries, the insurance private-Storage authorization
function and a WhatsApp reminder job that rechecks the latest transition
immediately before sending. Billing and support access remain
available so owners can manage payment obligations and request help. The
transition does not delete or alter patient records, subscriptions or
support history. Reactivation appends a new transition; it does not rewrite
the suspension event.

The additive migration adds the audit permission, append-only trigger and
Storage check. It has not been applied to any hosted database. A database
deployment must run the migration before the new directory query or operator
permission is used. Hosted migration, dedicated operator/MFA acceptance,
end-to-end enforcement checks, and explicit owner approval remain required.
Keep the clinic directory and access-management flags disabled until those gates pass. No
production migration, hosted configuration change or activation is authorized.

## Feature flags and informational campaigns

The commercial-controls migration adds private, append-only clinic flag
transitions and versioned campaign revisions. It has not been applied to any
hosted database. The application reads these tables only after the clinic
feature evaluator or the corresponding platform operator control is explicitly
enabled; deploy and verify the migration before enabling any of these flags.

Feature flag management requires the global AAL2 operator gate, a current
`VIEWER` grant, the `MANAGE_FEATURE_FLAGS` permission, and
`DENTALFLOW_PLATFORM_FEATURE_FLAGS_ENABLED=true`. The configured
`DENTALFLOW_PLATFORM_FEATURE_FLAGS_USER_IDS` must be a non-empty subset of
`DENTALFLOW_PLATFORM_ADMIN_USER_IDS`. Clinic-side evaluation additionally
requires `DENTALFLOW_CLINIC_FEATURE_FLAGS_ENABLED=true`. Flags default off,
require a state-specific reason, and enabled transitions must expire within
90 days. The two supported flags are `CLINIC_SETUP_GUIDANCE` and
`PLATFORM_CAMPAIGNS`; they affect optional setup guidance and informational
campaign visibility only. They never grant paid entitlements.

Campaign management independently requires `VIEW_PLATFORM_CAMPAIGNS` or
`MANAGE_PLATFORM_CAMPAIGNS` and
`DENTALFLOW_PLATFORM_CAMPAIGNS_ENABLED=true`, with a non-empty
`DENTALFLOW_PLATFORM_CAMPAIGNS_USER_IDS` subset of the global platform
allowlist. Campaigns are platform-wide informational announcements or
promotions, shown only to clinics whose `PLATFORM_CAMPAIGNS` flag is active.
They cannot modify plan prices, subscriptions, payments or billing. Campaign
copy is plain text, the visible window is limited to 90 days, and cancellation
appends a revision; replacing copy requires cancelling and creating a new
campaign. Each load and mutation is permission-checked and audited. Mutations
lock the current operator grant and use append-only, versioned history.

These controls are implemented and covered by local unit/security tests only.
No hosted migration or configuration was changed, no flag was enabled, and no
live billing action was performed. Before any activation, verify hosted
MFA/RBAC/audit behavior, migration compatibility, clinic scoping, expiry and
rollback with synthetic data; obtain separate owner approval.

## Unified operator audit history

The private audit page requires the dedicated
`DENTALFLOW_PLATFORM_AUDIT_ENABLED=true` gate, a separate non-empty
`DENTALFLOW_PLATFORM_AUDIT_USER_IDS` subset of the platform allowlist, AAL2
and the `VIEW_AUDIT_HISTORY` permission. It reads a fixed latest-50 window
covering 30 days and combines access decisions with append-only clinic
suspension/reactivation and support-ticket status transitions. It includes
operator and target identifiers, controlled actions/reasons and timestamps;
it does not read or display ticket content, patient data or campaign copy.

Feature-flag and campaign revisions are excluded unless
`DENTALFLOW_PLATFORM_AUDIT_COMMERCIAL_HISTORY_ENABLED=true`. Set that option
only after the commercial-controls migration is deployed and verified. When
disabled, the SQL does not reference those migration-71 tables.

The independent `DENTALFLOW_PLATFORM_AUDIT_EXTENDED_HISTORY_ENABLED=true`
setting includes immutable operator reply records and coupon draft/activation
revision metadata only after all their migrations are deployed and verified.
The report does not select reply bodies, customer authors, coupon codes,
provider offer IDs, or redemption/checkout data. Each coupon revision is
identified by its stored UUID and version; it is not proof of redemption,
settlement or eligibility. Both history flags default off and retain the
existing AAL2, audit permission and allowlist requirements.

The report
records stored application transitions only; access decisions do not prove
report delivery, and no source is independently verified against an external
provider.
