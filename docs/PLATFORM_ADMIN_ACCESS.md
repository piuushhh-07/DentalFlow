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

## Clinic suspension foundation

The private clinic access transition ledger records the clinic, operator,
monotonic version, previous and next suspension state, controlled reason
code and timestamp. It contains no clinical data or billing changes. The
migration is additive and does not create transition records or activate
suspension. An empty ledger represents no administrative restriction.

Before exposing a mutation, introduce a dedicated operator permission,
recheck and lock the active grant and clinic inside the transaction, compare
the expected version, require explicit confirmation and append exactly one
transition. Use a fixed reason code rather than patient or customer details.
The latest transition must determine the state; never rewrite history.
Enforce suspension across authenticated clinic routes, public booking,
patient portal, private Storage and background operations with explicit
exceptions for safe recovery, support and billing obligations. Test these
boundaries and reactivation before enabling the feature. No production
migration or hosted activation is authorized by the foundation.
