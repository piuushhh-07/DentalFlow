# Hosted AutoPay acceptance matrix

This is an evidence ledger, not a simulator or a plan-price verification.
For each variant, use distinct approved synthetic fixtures for cancellation
and the retained charge lifecycle. Never create or retain a mandate without
the specific approval required in the commercial launch gates.

| Plan variant         | Cancellation                     | First capture | Renewal |
| -------------------- | -------------------------------- | ------------- | ------- |
| Starter monthly      | Prior dashboard observation only | Pending       | Pending |
| Starter annual       | Pending                          | Pending       | Pending |
| Professional monthly | Pending                          | Pending       | Pending |
| Professional annual  | Pending                          | Pending       | Pending |
| Clinic Plus monthly  | Pending                          | Pending       | Pending |
| Clinic Plus annual   | Pending                          | Pending       | Pending |

The **Guarded Staging AutoPay Charge Evidence** workflow accepts the exact
plan code and phase. Configure the existing protected synthetic owner
reference for the approved fixture. A run for a different plan fails.
Every phase requires the original seven-day schedule and a matching processed
`subscription.authenticated` event; a provider lookup alone does not count.
Cancellation requires no successful payments and a confirmed immediate
provider cancellation before the first charge. First capture requires
exactly one successful payment; renewal requires at least two distinct
successful payments. Both charged phases reconcile provider captures,
processed webhooks, local entitlement dates and provider billing periods. Each capture requires a
matching processed event with a cleared lease and valid processing timestamps.
Duplicate or ambiguous processed events fail the evidence check and require
review; they are not counted as multiple completed captures.

For every completed cell, link the reviewed workflow run and provider
dashboard evidence, and record the fixture's non-sensitive reference
privately. Verify the actual authorized browser journey and retained data
separately. A cancellation fixture cannot also prove renewal. No accelerated
or simulated event counts as a real scheduled charge. If Test Mode cannot
produce an actual annual renewal within the acceptance window, record that
limitation and obtain an explicit launch decision rather than mark it passed.

## Execution and evidence handoff

For each approved plan variant, record the following in the private test
record, with only sanitized run links in this matrix:

- Exact plan code, interval, disclosed first charge amount and scheduled
  charge time; separate synthetic cancellation and retained-charge fixtures.
- Successful provider authorization and signed delivery evidence, with
  corresponding processed event and trial entitlement.
- Cancellation before charge, or distinct first capture and renewal events,
  with payment history and entitlement reconciliation.
- Browser sign-in, retained clinic data and denial after entitlement expiry,
  where applicable.

Run the existing signed-delivery and charge-evidence workflows against
their reviewed staging target only. Do not reuse an event or fixture across
incompatible phases. Record any unsupported provider path as blocked, not
passed. A test mandate requiring retention beyond the approved cancellation
window needs separate permission. No live payment is authorized.
