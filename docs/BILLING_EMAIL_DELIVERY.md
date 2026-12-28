# Billing email delivery contract

The intent builders are pure and do not send email. Use only verified,
persisted clinic subscription and payment records as inputs.

- Resolve the current active, non-revoked owner and verified email on the
  server, within the same clinic. Never accept a recipient from a webhook or
  client.
- Reserve each intent key per recipient in a durable outbox with a unique
  constraint. The key is not itself a delivery guarantee.
- Recheck owner membership, payment status and reminder eligibility before
  sending. Do not send stale failures after successful recovery.
- Use a provider that supports idempotency and reconcile ambiguous outcomes
  before retrying. Bound retries and avoid logging email addresses or payloads.
- Record delivery status and provider reference, with a retention policy.
  Keep clinical data and card details out of notification content.
- Configure a verified sending domain, sender identity and reviewed public
  billing URL before enabling delivery. Default to disabled. Run synthetic
  staging acceptance first.

No production sender, schedule or credential is configured in this change.
Provider-mandated pre-debit notices are separate from DentalFlow reminders.

## Outbox storage

The additive Prisma migration introduces a recipient-scoped unique intent key,
composite clinic foreign keys, a bounded attempt count, and explicit delivery
states. No email address, rendered message, credentials or clinical data is
stored. The table is server-only; RLS is enabled and Data API privileges are
revoked.

A future worker must reserve with a conditional update, revalidate current
owner membership and verified email, and use a processing token to fence
completion. An expired or ambiguous send must enter UNCERTAIN, not be
automatically retried. SENT requires a provider message reference and a
timestamp. A worker must never retry after the five-attempt limit.

The schema alone does not enqueue or deliver messages. Hosted migration
approval, disposable integration verification, retention policy and provider
acceptance are separate gates.

## Processing state transitions

The database-backed worker primitives atomically claim a due record, increment
attempts, and fence subsequent writes with the unique token and five-minute
lease. Definitively rejected retryable sends back off for one, two, four and
eight minutes; the fifth failed attempt is terminal. Expired leases and
ambiguous provider outcomes are quarantined as UNCERTAIN and are never
automatically reclaimed. SENT records indicate provider acceptance, not
confirmed inbox delivery.

These primitives are not wired to a scheduler or sender. The caller must
resolve and recheck eligibility, use provider idempotency, and classify
outcomes conservatively. Only explicit evidence of non-acceptance permits
a retry. No hosted execution or outbound messages are enabled.

## Recipient preparation

The server-only adapter reads the Auth account by user ID using the existing
admin client. It rejects anonymous, banned, unconfirmed or mismatched
accounts and never falls back to profile or clinic contact email. It checks
the current active owner and lease before and after Auth resolution,
regenerates the intent from the latest subscription and scoped payment
records, and requires exact intent-key equality. Historical payment and
cancellation emails are limited to three days; failed payment notices are
suppressed after recovery or when the subscription is no longer past due.

This is a preparation step, not an atomic authorization across Auth, the
database and an external provider. A future sender must minimize the time
between preparation and delivery, enforce a timeout shorter than the lease,
and avoid logging the returned address or content. Confirm hosted Auth email
confirmation settings and existing account provenance before enabling email.
No sender or scheduler is active.

## Queue population

The clinic-scoped scanner reads only the latest subscription and its scoped
payments, generates reminder and recent event intents, and reserves them for
active owners using recipient-scoped unique inserts. It excludes historical
events before membership creation and suppresses recovered payment failures.
Owner pages are bounded to 25; callers must exhaust the returned cursor.
Payment scans above 100 records in the three-day window fail explicitly
instead of silently dropping events. Delivery preparation still verifies the
current owner and Auth account and regenerates the exact message.

No automatic scheduler is installed. A future guarded coordinator must page
clinics and owners, handle scan-limit errors, and impose a runtime budget.
Hosted migration and delivery activation remain separate gates.

## Bounded coordinator

The scan coordinator returns a continuation cursor for clinic and owner
pages. A caller must persist that cursor until a complete sweep, restart
after completion, and surface scan failures rather than losing progress.
The processing coordinator handles up to 20 expired leases and 20 due jobs
per call, with a cooperative 20-second budget between operations. An
injected transport receives a stable delivery ID and a ten-second abort
signal. The transport must honor that signal; it is not a hard runtime
deadline for database or Auth requests.

Preparation failures can retry because no send was attempted. A thrown
transport error is ambiguous and quarantined. The coordinator records
only aggregate counts and does not log message contents or recipients.
Integration uses a synthetic transport, not an external email provider.
A production caller, durable scan checkpoint, configured sender, guarded
schedule and end-to-end hosted verification are still required.

## Durable scan checkpoint

The additive migration stores a single private scan checkpoint with clinic
and membership cursors and the most recent completed sweep timestamp.
A transaction-scoped advisory lock excludes overlapping scans without
waiting. Queue inserts and checkpoint advancement commit together; an
error rolls both back. The transaction is bounded to 30 seconds. A busy
result is not a completed scan. The cursor deliberately has no foreign
keys so deleted clinics or memberships do not prevent forward scanning.

No cron route or schedule is installed yet. A future caller must monitor
failures and sweep duration, particularly the payment scan limit, and
keep provider delivery disabled until hosted acceptance. The checkpoint
contains no addresses, message bodies, or clinical data.

## Guarded scan endpoint

The POST-only endpoint at `/api/cron/billing-notification-scan` authenticates
a dedicated bearer secret (`BILLING_NOTIFICATION_CRON_SECRET`, at least 32
characters) before examining any other configuration. It additionally
requires `DENTALFLOW_BILLING_SCAN_ENABLED=true` and the existing pinned
Preview staging billing target. Production and unconfigured environments
are denied. The endpoint returns aggregate scan results only, with a
non-cacheable response and explicit busy or failure status.

No automatic cron schedule has been installed. An approved staging job
runner can invoke this endpoint after the additive migrations and
synthetic fixtures are verified. This endpoint only populates the queue;
it does not claim or send email. Provider transport, the delivery
endpoint, scheduling cadence, and hosted acceptance remain separate work.

## Staging email transport

Resend is the proposed provider, using its HTTPS email API and stable
Idempotency-Key header. See https://resend.com/docs/dashboard/emails/idempotency-keys
for the provider's 24-hour key retention and conflict behavior. Ambiguous
responses remain quarantined rather than retried, even beyond that window.
A rate-limit response permits bounded retry; provider acceptance is not
proof of inbox delivery.

The POST-only delivery endpoint requires a separate
`BILLING_DELIVERY_CRON_SECRET`, explicit
`DENTALFLOW_BILLING_DELIVERY_ENABLED=true`, and the pinned staging target.
Before claiming work, it validates `BILLING_RESEND_API_KEY`,
`BILLING_EMAIL_FROM`, and `BILLING_EMAIL_STAGING_RECIPIENT`. Only the exact
verified Auth address matching the configured test recipient can be sent.
Other recipients are skipped, never redirected. Use exclusively synthetic
staging accounts and a verified sending domain. Do not enable against
shared real customer data. No secrets or schedule are provisioned here.

Production remains blocked. Hosted synthetic acceptance, operational
reconciliation of UNCERTAIN records, retention and provider approval are
required before enabling a real delivery schedule.

## Owner notification history

The billing notification page is accessible only to an active owner,
including expired subscriptions, and is scoped to that owner's recipient
ID and selected clinic. It provides counts, fixed status filters and
20-record pages. It exposes fixed categories rather than raw intent keys,
and omits recipient addresses, message contents and provider references.
Provider acceptance is explicitly distinguished from inbox delivery.
The page handles an unapplied outbox migration without treating it as an
empty history. It does not enable sending or permit manual retries.

## Disposable lifecycle acceptance

A synthetic lifecycle test exercises the actual queue, recipient resolution,
worker, HTTP transport adapter and owner history against the disposable
database. The injected HTTP implementation returns a rate-limit response
followed by acceptance; no external request is made. It checks retry
eligibility, stable idempotency key and payload, persisted acceptance,
duplicate scan suppression and cross-clinic history isolation. Existing
tests cover ambiguous outcomes and revoked or invalid eligibility.

Passing disposable integration is not hosted provider acceptance. Before
commercial activation, verify the sending domain and approved test inbox,
apply the additive migrations to the approved staging target, exercise
both authenticated endpoints with synthetic fixtures, confirm provider
acceptance and inbox receipt separately, and reconcile uncertain records.
Record evidence without email addresses, message contents or secrets.
Production delivery remains disabled.

## Operator queue observation

The MFA-protected platform overview now reads only the latest scan checkpoint
timestamps and aggregate counts for due pending/retry records, expired or
missing processing leases, uncertain deliveries and terminal failures.
The displayed due count describes records with a due timestamp, not a
guarantee that the worker considers every record eligible. An absent
checkpoint is not a completed scan. An unavailable query or unapplied
migration is reported as unavailable, never as zero failures.

The read-only query uses one database snapshot without selecting recipient,
clinic, cursor, event or provider identifiers. It does not send or retry an
email or enable a schedule. The counters are operational evidence only;
the current worker endpoints remain staging-only. Validate the hosted
notification schedule, provider acceptance and inbox delivery independently.

## Trial email eligibility

The existing billing scan prepares welcome during the first 24 hours,
the three-day reminder when more than 24 and at most 72 hours remain,
the final reminder during the last 24 hours and expiry during the next
24 hours. Use UTC elapsed time. Display the deadline in the clinic time
zone with a UTC fallback. A missed stage is never backfilled. Preserve
the existing three-day key and use separate recipient-scoped keys for
the other stages. Delivery checks the current phase again.

Owners can choose optional trial email under Billing → Billing
notifications. The Supabase account metadata field
`dentalflow_trial_emails` must be boolean true at delivery. Missing or
malformed values skip optional messages. Metadata cannot authorize an
owner or modify access. The existing scheduled first charge notice,
payment, renewal and cancellation notices remain transactional.
Opting in affects future deliveries and never replays a skipped email.

Confirm NEXT_PUBLIC_SITE_URL is a reviewed, bare HTTPS origin before
testing the upgrade link. Invalid or missing configuration retains
manual Billing navigation. Transport remains limited to the staging
allowlist. Do not enable a sender or schedule without separate approval.
