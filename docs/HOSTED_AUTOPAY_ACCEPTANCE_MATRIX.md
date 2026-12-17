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
Cancellation requires no successful payments and a confirmed immediate
provider cancellation before the first charge. First capture requires
exactly one successful payment; renewal requires at least two distinct
successful payments. Both charged phases reconcile provider captures,
processed webhooks, local entitlement dates and provider billing periods.

For every completed cell, link the reviewed workflow run and provider
dashboard evidence, and record the fixture's non-sensitive reference
privately. Verify the actual authorized browser journey and retained data
separately. A cancellation fixture cannot also prove renewal. No accelerated
or simulated event counts as a real scheduled charge. If Test Mode cannot
produce an actual annual renewal within the acceptance window, record that
limitation and obtain an explicit launch decision rather than mark it passed.
