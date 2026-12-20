# Guarded staging Playwright E2E runbook

## Purpose

The repository has browser tests for owner/staff access, schedule navigation, patient export, read-only navigation across appointments, patients, billing, insurance, dental lab, inventory, sterilisation, equipment, HR and finance modules, the staff-invitation screen, the public patient portal, and optional schedule-resource lifecycle operations. The module and portal checks do not submit invitations, send magic links, or mutate clinic records. The normal GitHub Actions CI job does not execute Playwright against a hosted application. This workflow provides an explicit, manually triggered staging run.

It is not a production smoke-test workflow and must not be pointed at a real clinic.

## Required GitHub environment

Create the GitHub Actions environment named `e2e-staging` and configure these environment secrets:

- `PLAYWRIGHT_BASE_URL` — HTTPS URL of the dedicated staging deployment.
- `E2E_ALLOWED_HOST` — exact hostname for that staging deployment (hostname only).
- `VERCEL_AUTOMATION_BYPASS_SECRET` — the Vercel project automation protection secret. Keep deployment protection enabled; configure the secret only in the guarded GitHub environment. The browser fixture obtains an origin-scoped cookie without following redirects or attaching the secret to general browser requests.
- `E2E_OWNER_EMAIL` and `E2E_OWNER_PASSWORD` — dedicated staging OWNER account.
- `E2E_STAFF_EMAIL` and `E2E_STAFF_PASSWORD` — dedicated staging STAFF account in the same synthetic clinic.
- `E2E_TEST_CLINIC_ID` — UUID of the dedicated synthetic clinic used by both accounts.

Do not put credentials in workflow inputs, source files, PR comments, or logs. Use dedicated test accounts and synthetic patient records only. The browser tests assert the clinic ID after login so credentials configured for a different clinic fail closed.

## Run procedure

1. Independently inspect the Vercel deployment record. Require a READY
   main-project Preview at the exact full master revision, not a branch
   alias, custom domain, production target, or old deployment. Verify its
   staging Supabase target, its Test Mode configuration, and protected
   access. Record the immutable deployment URL, full Git SHA, and metadata
   review evidence.
2. Confirm the target clinic contains only synthetic test data and the OWNER/STAFF accounts belong to that clinic.
3. Open **Actions → Guarded Staging Playwright E2E → Run workflow**.
4. Run from `master`, select `yes` for the dedicated staging target, enter
   the independently reviewed immutable deployment URL and full Git SHA,
   and leave resource mutations disabled for the normal read-only suite.
   The URL and SHA are operational metadata, not credentials. Do not
   enter a bypass secret, access token, or signed URL.
5. Review the complete Playwright report and deployment logs. Record the workflow run URL and commit SHA in the progress tracker.

The workflow requires a clean HTTPS origin with no embedded credentials, non-default port, path, query, or fragment. It requires an exact host match, explicitly rejects `dental-flow-brown.vercel.app`, validates the clinic UUID, and requires distinct synthetic OWNER and STAFF accounts and their credentials. It does not print secret values. Before entering credentials, each authenticated browser suite also requires a successful direct response from the exact allow-listed HTTPS login URL without redirects. Local invocations of authenticated suites require `E2E_ALLOWED_HOST` as well. Owner and staff tests check direct platform-admin denial. The workflow also binds the reviewed immutable Preview URL to the exact
configured origin and allow-listed host, and requires the complete
reviewed deployment SHA to equal the workflow's Git SHA. A stale Preview,
branch alias or mismatched commit is rejected before browser tests.
These checks validate the provided review inputs; they do not query
Vercel's deployment metadata or prove the supplied SHA belongs to
that URL. Keep the independently reviewed Vercel record with the run.
A matching host alone does not prove the deployment uses staging data;
the billing verification marker before authentication is a separate
runtime isolation safeguard.

## Optional resource mutation suite

The schedule-resource suite creates synthetic dentists and chairs, tests duplicate/rename handling, and deactivates the created resources. It is skipped by default.

Only enable **include_resource_mutations** when:

- the configured clinic is dedicated to E2E and contains no real clinic resources;
- the staging host is the exact allow-listed host;
- the run has been explicitly reviewed as a disposable synthetic test.

The workflow maps the resource test clinic and host to the same validated E2E clinic/host. Created resources are deactivated at the end of the test, but the test is still a write operation and must remain opt-in.

## Boundaries

- The workflow runs only by manual dispatch from `master`.
- It must never be pointed at production or a real clinic.
- It does not perform real payment transactions, Razorpay production calls, WhatsApp sends, migrations, or production data changes.
- The test suite is only as reliable as its dedicated environment, accounts, and synthetic data.
- A skipped test is not a pass. Review the report for passed, failed, and skipped test counts.

## Hosted Razorpay Test Mode walkthrough

On the reviewed, protected AutoPay Preview, visit `/staging/billing-walkthrough` and select **Verify plan catalogue**. Confirm that all six entries pass before using a one-time claim. Record the deployment commit, check time and result. This read-only check compares the latest staging terms and limits with the commercial catalogue and checks each linked Test Mode plan’s ID, INR price and frequency. The result can be cached for five minutes per deployment. It proves neither mandate authentication nor payment capture.

Select **Verify receiver and expired checkouts** on the same protected Preview. This sends only an unsigned empty POST to the fixed staging receiver and reports whether the expected signature rejection was returned. It checks at most ten expired, provider-linked checkout reservations by read-only Test Mode lookup and returns aggregate results only. Non-terminal, paid, mismatched or unavailable records require individual review; do not infer cancellation or mutate reservations from this report. It does not establish signed delivery. Results can be cached for five minutes per deployment.

Run `node --import tsx scripts/staging-billing-walkthrough.ts` in a trusted interactive environment with Chromium installed (`npx playwright install chromium`). Use an immutable Vercel Preview of the reviewed mandate-first revision. Confirm that its Vercel Preview variables point to staging Supabase and Razorpay Test Mode. For a protected Preview, supply `VERCEL_AUTOMATION_BYPASS_SECRET` through the runner’s secret environment. The walkthrough uses it for the reviewed Vercel origin and opens Razorpay in a separate browser context.

Verify that the dedicated receiver also runs the reviewed mandate-first revision. It needs the staging `DATABASE_URL`, staging `SUPABASE_CA_CERT`, Test Mode `RAZORPAY_KEY_ID`, and matching Test Mode `RAZORPAY_WEBHOOK_SECRET`. Confirm that Razorpay Test Mode is configured to send subscription webhooks, including `subscription.authenticated`, `subscription.cancelled` and `subscription.charged`, to `https://dentalflow-staging-webhook.vercel.app/api/webhooks/razorpay`. Before signing in, the runner requires an unsigned request to return HTTP 400 with `Invalid webhook signature.` This checks receiver reachability and its configuration guard. A processed provider event is required to verify delivery and persistence.

Set `REVIEWED_STAGING_PREVIEW_URL` to the reviewed Preview origin and `BILLING_TEST_PLAN_CODE` to one of the [six commercial plan codes](../src/features/billing/lib/billing-commercial-plans.ts). Set `APPROVE_STAGING_AUTOPAY_WALKTHROUGH=true` after reviewing the target and approving creation of a synthetic clinic and Test Mode mandate. Supply the following through the runner's secret environment.

- `STAGING_DATABASE_URL` and `SUPABASE_CA_CERT` for the staging pooler and its TLS certificate.
- `STAGING_SUPABASE_ANON_KEY`, `BILLING_TEST_OWNER_EMAIL`, and `BILLING_TEST_OWNER_PASSWORD` for a fresh confirmed synthetic staging user with no clinic or prior trial.
- `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` for the staging merchant's test account.

The runner reports fixed checkpoint names before each major stage and identifies the last checkpoint on failure. Capture the checkpoint and error class only; do not share browser traces, request headers, credentials, full provider responses or checkout links. A failed run after clinic creation may leave a synthetic clinic or provider reservation; review it before repeating with another owner. Do not report a checkpoint as completed merely because it was entered.

The runner verifies all six provider plans against the application's prices, INR currency and billing intervals. It creates a synthetic clinic, checks consent and the checkout reservation for the selected plan, and opens Razorpay for manual Test Mode authorization. Use a [Razorpay subscription test card](https://razorpay.com/docs/payments/subscriptions/test) before the displayed deadline. Never enter real card details or use a banking app. The ₹5 Test Mode verification for a future start is separate from a subscription fee. The 15-minute window starts when terms are displayed. An attempted checkout spends the one-time claim even when abandoned.

A future-start Test Mode authorization may produce no webhook. The runner checks the same subscription with Razorpay and uses **Refresh authorization status** while the reservation is valid. The owner action verifies the mandate server-side on the isolated staging Preview. Record a lookup and a signed event as distinct evidence. A lookup can only confirm a trial. The runner verifies trial access, at least seven days before the scheduled first charge, and zero subscription-fee payments at that point. By default it cancels the mandate before the first fee and checks cancellation in DentalFlow and Razorpay, including a processed cancellation webhook for the same mandate before the scheduled first fee. Record any provider verification transaction separately.

Razorpay documents a three-day test card validity window for subsequent debits. A card authorization alone cannot demonstrate the seven-day scheduled charge. Keep that gate open until a supported test path can follow the full schedule. Do not charge early, backdate consent or alter the application clock.

To collect first-charge and renewal evidence, use a separate fresh synthetic owner and explicitly approve retention with `APPROVE_STAGING_RETAIN_MANDATE=true`. After the scheduled provider charge, run `node --import tsx scripts/staging-autopay-charge-evidence.ts` with the same staging database, CA and Razorpay Test Mode credentials, `BILLING_TEST_OWNER_ID`, and `BILLING_TEST_CHARGE_PHASE=first`. Run again with `BILLING_TEST_CHARGE_PHASE=renewal` after a subsequent scheduled charge. The verifier correlates captured provider payments, processed webhooks and persisted billing periods without changing the schedule.

For reproducible evidence without a local runner, use the manually dispatched
[Guarded Staging AutoPay Charge Evidence workflow](../.github/workflows/staging-autopay-charge-evidence.yml)
on reviewed master. Configure a dedicated GitHub environment named
`billing-staging-evidence`, restricted to master, with an authorized reviewer
and the staging-only secrets `STAGING_DATABASE_URL`, `SUPABASE_CA_CERT`,
`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `BILLING_TEST_OWNER_ID`.
Enter secrets directly in GitHub, not in chat or workflow inputs. Select
`confirm_staging_read_only=yes` and `phase=first` or `phase=renewal`
after the corresponding scheduled charge. The workflow validates the isolated
target and synthetic owner through the existing verifier, makes only provider
GET requests and database reads, and reports a count without identifiers.
A successful run is evidence for that synthetic mandate and phase only.
It cannot create a mandate, accelerate a charge, or substitute for the actual
authorization and cancellation walkthrough. Record the run link in the launch
gate. Never populate this environment with live credentials.

Use a fresh synthetic owner for each run. Preserve the clinic for inspection and check for a pending or active Test Mode mandate if a run stops after checkout. Cancel any mandate that is no longer needed. Keep credentials and checkout links out of logs.

### Verify a signed authorization retry

After the signing-secret diagnostic passes and Razorpay Test Mode reports successful authorization delivery, dispatch **Guarded Staging Signed Delivery Evidence** on reviewed master with the exact authorized synthetic owner's event ID. Leave the optional retry baseline blank. The verifier requires one processed authorization for that mandate and emits a SHA-256 fingerprint of the persisted event and trial metadata, not raw identifiers.

Record the baseline run and fingerprint. If approved, request redelivery of the **same** Test Mode event through the provider dashboard. After confirming that delivery, dispatch the same workflow with the same event ID and the recorded fingerprint in `retry_baseline`. The fingerprint must match; a changed event, processing attempt, trial window or subscription fails the check. Keep the Razorpay delivery results and both workflow links with the acceptance record. A matching fingerprint alone cannot prove that Razorpay actually retried the delivery.

### Recheck a cancelled trial

The runner checks immediate provider cancellation, zero payments, the original trial claim and loss of dashboard access before waiting for a signed cancellation event. It repeats these checks after the event. A timeout leaves signed delivery open even if the first checks passed.

1. Confirm the isolated staging project. Run the [read-only cancellation query](../scripts/staging-cancellation-evidence.sql) there. It selects only cancelled walkthrough trials named by the synthetic clinic convention, linked to the consent's subscription and clinic. Match the plan and IST timestamps to exactly one attempt. Stop if the match is ambiguous or absent.
2. Require `terms_match`, `cancelled_before_fee` and zero `payment_rows`. A positive `processed_in_window` requires a processed cancellation for the same provider subscription and plan, created during the trial before the scheduled fee. This database check cannot prove remote status or dashboard behavior on its own.
3. If `received` is zero, inspect Razorpay **Test Mode** delivery history at the cancellation time. Check the event selection, endpoint and HTTP result. Zero stored rows cannot distinguish missing delivery from rejection before persistence. If a row exists but none qualifies, review processing status and event matching. Record only the outcome and timestamps. Preserve the claim, avoid another checkout and keep credentials, identifiers and payloads private.

For HTTP 400, compare **CDN Requests** with **Runtime Logs** in the [dedicated staging receiver](https://vercel.com/piuushhh-07s-projects/dentalflow-staging-webhook/logs). Confirm the deployed revision contains the diagnostics. Filter runtime logs for `[staging-webhook]`. Requests with neither a signature nor an event ID, including the unsigned preflight, produce no diagnostic.

| Reason                                     | Check                                                                                                                                                                               |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signature_missing`                        | An event ID header arrived without a signature. Check the delivery headers at the source.                                                                                           |
| `signature_rejected`                       | Verification failed. Have the owner check the Test Mode endpoint's signing secret and raw request integrity privately. Never substitute the API key secret or disable verification. |
| `event_id_rejected` or `encoding_rejected` | Signature verification passed. Check the event ID header or UTF-8 encoding respectively.                                                                                            |
| `event_rejected`                           | Check the signed event format and possible event ID conflicts.                                                                                                                      |
| `other_rejection`                          | Review the deployed handler's error contract. Keep the delivery unresolved.                                                                                                         |

These labels identify the rejection stage only. Require a matching processed event for acceptance.

### Expired Test Mode reservation recovery

On the protected staging Billing page, the owner may explicitly refresh an expired provider-linked reservation. The server verifies the exact provider and clinic/plan references, terminal expired or cancelled status, zero paid cycles, and unchanged local checkout with no payment records. Only the local terminal status and obsolete checkout URL may change. Trial claims remain intact; this is not a fresh trial, cancellation request, signed webhook or proof of payment. No production use is allowed. A mismatch or unavailable provider lookup must leave the reservation pending for support review.
