# Password recovery activation

The recovery flow is disabled unless
`DENTALFLOW_PASSWORD_RECOVERY_ENABLED=true` and a valid HTTPS
`NEXT_PUBLIC_SITE_URL` are configured. The email request and reset use
isolated, non-persistent Auth clients, not the browser's existing session.
Only a successful recovery OTP verification permits password updates.
No GET request consumes the token. Global sign-out is attempted after
verification; existing access JWTs may remain valid until expiry.
Generic sign-in callbacks reject explicitly marked recovery credentials and
ambiguous queries before contacting Auth. A provider-marked recovery PKCE
exchange is rejected without publishing its session cookies. Normal sign-in
callbacks publish cookies only after matching the freshly exchanged identity
to a confirmed Auth user and completing application verification.

Before enabling, configure the approved staging Auth recovery template
to link to the fixed reset page:

```text
<a href="{{ .SiteURL }}/reset-password?token_hash={{ .TokenHash }}&type=recovery">
  Reset password
</a>
```

Review the exact site URL, redirect allowlist, SMTP, CAPTCHA, rate limits,
token expiry, log redaction, password security policy, and password-change
notification settings. Test valid, expired, reused and wrong-type tokens,
existing browser sessions, lost responses and session revocation. Do not
enable in production before acceptance. No provider emails or live
password changes are performed by repository tests.

Reference: https://supabase.com/docs/guides/auth/passwords
