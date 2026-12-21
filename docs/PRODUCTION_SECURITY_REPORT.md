# DentalFlow production security report

## Verified controls

- Platform operator MFA and AAL2 server-side checks.
- Exact operator allowlist and fresh durable grant lookup.
- AAL2, permission and audit checks before protected operator reads.
- Clinic membership, owner/staff and revoked-session checks.
- Support queue selection excludes customer-authored reply copy.
- Webhook and billing code uses signature verification and idempotency
  safeguards.
- Production/development database URLs use loopback fallback for generation.
- Dependency audit reports zero findings.
- Secret-bearing hosted environments are not stored in source or reports.

## Defenses and residual risks

| Area                       | Status                              | Residual evidence needed                              |
| -------------------------- | ----------------------------------- | ----------------------------------------------------- |
| RLS                        | IMPLEMENTED — VERIFICATION REQUIRED | Hosted migration and role-policy acceptance           |
| Private Storage            | BLOCKED — OWNER APPROVAL            | Hosted private-object authorization and restore drill |
| Operator revocation        | VERIFIED LOCALLY                    | Hosted grant revocation and session replay            |
| Webhook security           | VERIFIED LOCALLY                    | Signed staging delivery and provider delivery         |
| Rate limiting              | IMPLEMENTED — VERIFICATION REQUIRED | Hosted load and abuse testing                         |
| Leaked-password protection | BLOCKED — EXTERNAL SERVICE          | Supabase plan/provider evidence                       |
| Backup secrecy             | BLOCKED — OWNER APPROVAL            | Independent encrypted destination and key custody     |
| Deployment headers/TLS     | IMPLEMENTED — VERIFICATION REQUIRED | Hosted response-header and TLS scan                   |

No security review finding in the reviewed changes was classified as
exploitable. Hosted acceptance remains required for RLS, Storage, MFA,
provider and runtime-role controls.
