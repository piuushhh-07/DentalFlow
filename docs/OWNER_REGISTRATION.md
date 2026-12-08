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

## Confirmation resend

The registration and login pages link to a guarded resend form. It validates
the email, uses the existing fixed HTTPS callback and invokes only the Auth
signup resend operation. Unknown and already confirmed account responses
are masked. Rate-limit responses advise the user to retry later; actual
cooldown enforcement is provided by Supabase Auth and must be verified on
the hosted target before activation. An expired callback directs the user
to sign in or request a fresh verification link.

No emails were sent in repository tests. CAPTCHA, hosted rate limits,
email templates, redirect allowlist, and delivery acceptance remain gates.
