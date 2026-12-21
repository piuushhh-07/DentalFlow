# DentalFlow controlled pilot launch plan

## Pilot scope

Maximum five explicitly approved dental clinics. Each clinic must use approved
synthetic or legally approved real data, isolated support channels and an
owner-designated pilot coordinator.

## Before onboarding

- Reviewed production migration and rollback.
- Verified database and private-object backup/restore.
- Razorpay authorized Test or live process approved by the accountable owner.
- Approved legal documents and support/grievance contacts.
- Independent monitoring and acknowledged escalation.
- Dedicated staff accounts and role review.
- Clinic data import and export plan.
- Named primary and backup responders.

## Daily operating checks

- Application liveness and database readiness.
- Webhook and payment backlog.
- Auth, Storage and scheduled-job failures.
- Clinic access and staff revocation.
- Support ticket acknowledgement.
- Backup freshness and storage errors.

## Success criteria

- No unresolved P1 incident.
- No cross-tenant or unauthorized export finding.
- Required billing and cancellation journeys verified.
- Restore and rollback rehearsal accepted.
- Pilot users complete onboarding and core workflows.
- Support acknowledgement and incident contacts are measured.

## Expansion criteria

Expansion requires owner acceptance, stable monitoring, stable billing
reconciliation, verified data recovery and no unresolved mandatory gates.
