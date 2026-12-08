# Public sales enquiries

The contact page is public. Submission is disabled by default. No database
or clinical data is accessed. Accepted enquiries are sent to a fixed sales
inbox, not stored in a clinic lead table.

Before activation:

- Approve the business contact privacy notice, processor arrangements,
  inbox access and retention/deletion policy.
- Configure isolated preview Upstash Redis, server-only credentials, a
  random secret of at least 32 characters and a verified Resend sender
  and controlled recipient. Set the exact HTTPS site origin.
- Enable the flag only in the approved environment. Confirm the form
  remains disabled without complete configuration.
- Verify a synthetic submission, consent rejection, honeypot rejection,
  cross-origin rejection, body limit, shared quota, provider failure and
  actual inbox receipt. Do not use patient information.
- Review abuse controls and provider costs before production activation.
  Quotas are 20 accepted attempts globally and two per normalized email
  in a rolling window starting at the first attempt (one hour). Quota
  reservation precedes delivery; failures consume quota. Redis failure
  prevents email delivery. A distributed attacker can exhaust the global
  quota; consider provider edge abuse controls before public rollout.
- No automatic retries on uncertain delivery. Provider acceptance is
  not proof of inbox receipt. Manual follow-up is required.

Disable the flag to stop new submissions. Never expose provider credentials
or copy enquiry details into logs. No live email or infrastructure
configuration is authorized by this implementation.
