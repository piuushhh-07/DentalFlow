# Platform administrator access foundation

The protected platform-admin route is a restricted placeholder. It does not
read clinic records or execute administrative mutations. No database
permissions, roles or tenant access rules have been changed.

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
- Add durable access grants/revocation and security audit evidence before
  allowing platform data access. Do not rely on token metadata as a grant.
- Test hosted anonymous, clinic owner, staff, allowlisted AAL1, allowlisted
  AAL2, mismatched, expired and revoked sessions using synthetic accounts.
- Review factor lifecycle, session revocation and emergency disable
  procedures. Removing an ID requires deployment of the revised config.
- Independently authorize every future platform loader and mutation.
  Provide aggregate-only views initially, no impersonation, no clinical
  records and no unrestricted account or billing changes.

This is a foundation, not a completed platform role-management system.
No account was created, no MFA factor enrolled, no environment configured
and no production access enabled.
