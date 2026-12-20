# Legal policy publication gate

The five policy routes and shared navigation are implemented. They show
publication status only; draft content in the policy catalogue is for
review and does not constitute an agreement or final notice. Search
indexing is disabled for these pages. No runtime flag publishes drafts.

Before commercial launch, the operator and qualified legal reviewer must
approve the actual contracting entity, business address, contact and
grievance channels, governing terms, data-processing responsibilities,
applicable privacy and consumer obligations, and payment terms.

## Review checklist

- Privacy: inventory account, sales, payment, clinical and support data;
  confirm purposes, collection, processors, hosting, transfers, security
  controls, disclosures, privacy requests and incident responsibilities.
- Terms: review scope, authorized use, service commitments, intellectual
  property, clinical responsibilities, liability and dispute arrangements.
- Subscription: verify the actual checkout disclosures, authorization,
  verification payment, renewal, cancellation, plan changes and expiry
  against approved provider behavior and applicable obligations.
- Refunds: establish eligibility, exceptions, escalation, review timelines
  and processing rules. Verify operational handling.
- Retention: approve a category-specific schedule, backup expiration,
  legal holds, export and deletion processes, including sales inboxes.
- Verify accessibility and customer-facing contact channels. Do not publish
  unsupported compliance, security, refund or retention promises.

After review, implement a versioned policy publication revision containing
the approved text, effective date and operator details. Record sign-off
outside source control without secrets or customer information. Review
registration and checkout acceptance requirements and evidence retention.
Confirm the revised pages are accessible before activating public signup,
paid billing or sales collection. An approved policy revision and hosted
acceptance remain commercial launch gates.

This change does not activate customer registration, subscriptions or
sales enquiries, and does not modify clinical access or deletion behavior.

Production owner signup remains closed while the policy catalogue is pending,
even if the registration environment flag is enabled. A reviewed policy
publication revision must update this code gate; isolated Preview testing
continues to require its separate explicit signup configuration.

## Domain and support email handoff

These checks prepare for publication but do not authorize purchases,
transfers, DNS changes, email sending or clinical onboarding.

| Decision or check            | Required owner evidence                                                                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contracting identity         | Reviewed actual entity name, operator address, grievance and support contact details                                                              |
| Branded web domain           | Owner-controlled registrar account, chosen hostname, registrar renewal owner and budget                                                           |
| Deployment mapping           | Review exact Vercel project, verify domain control and TLS, and retain the prior working hostname until separately approved cutover               |
| Support and grievance mail   | Confirm owner-controlled mailbox, backup access, published support hours and case intake process                                                  |
| Transactional mail           | Review configured sender and authentication (SPF, DKIM, DMARC), provider limits and bounce handling before sending                                |
| Privacy-safe mail smoke      | Use a synthetic recipient and opaque reference, verify receipt and sender authentication, and record acknowledgement without real patient content |
| Publication and registration | Qualified reviewer approval, approved effective date and version, versioned acceptance record and hosted readiness evidence                       |

Record each result in the restricted operator review record and link
sanitized evidence from the launch tracker. A Vercel project hostname,
draft policy page or unverified email address is not evidence of branded
domain control, mail delivery, legal approval or paid onboarding readiness.
