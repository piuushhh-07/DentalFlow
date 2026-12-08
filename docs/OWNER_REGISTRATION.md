# Clinic owner registration

The first registration increment adds a public account page and a guarded
Supabase email/password signup action. It uses a configured HTTPS origin
for the fixed authentication callback, never caller-supplied redirects.
It avoids account existence disclosure and does not grant clinic membership,
a trial or an entitlement directly. Clinic creation requires a verified,
non-anonymous email account.

The feature defaults off. Before enabling
`DENTALFLOW_OWNER_SIGNUP_ENABLED=true`, verify the configured
`NEXT_PUBLIC_SITE_URL`, exact Auth redirect allowlist, email confirmation
requirement, SMTP delivery, password policy, CAPTCHA and signup rate limits
on an approved isolated staging target. Test duplicate signup, unconfirmed
and expired links, callback cookie handling, and verified onboarding.
The unexpected immediate-session branch attempts local session cleanup;
hosted confirmation settings remain a mandatory activation gate.

No Auth settings, customer accounts, emails, production secrets or billing
activation were changed. Public registration is not commercially approved.
