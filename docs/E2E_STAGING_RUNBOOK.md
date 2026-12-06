# Guarded staging Playwright E2E runbook

## Purpose

The repository has browser tests for owner/staff access, schedule navigation, patient export, read-only navigation across appointments, patients, billing, insurance, dental lab, inventory, sterilisation, equipment, HR and finance modules, the staff-invitation screen, the public patient portal, and optional schedule-resource lifecycle operations. The module and portal checks do not submit invitations, send magic links, or mutate clinic records. The normal GitHub Actions CI job does not execute Playwright against a hosted application. This workflow provides an explicit, manually triggered staging run.

It is not a production smoke-test workflow and must not be pointed at a real clinic.

## Required GitHub environment

Create the GitHub Actions environment named `e2e-staging` and configure these environment secrets:

- `PLAYWRIGHT_BASE_URL` — HTTPS URL of the dedicated staging deployment.
- `E2E_ALLOWED_HOST` — exact hostname for that staging deployment (hostname only).
- `E2E_OWNER_EMAIL` and `E2E_OWNER_PASSWORD` — dedicated staging OWNER account.
- `E2E_STAFF_EMAIL` and `E2E_STAFF_PASSWORD` — dedicated staging STAFF account in the same synthetic clinic.
- `E2E_TEST_CLINIC_ID` — UUID of the dedicated synthetic clinic used by both accounts.

Do not put credentials in workflow inputs, source files, PR comments, or logs. Use dedicated test accounts and synthetic patient records only. The browser tests assert the clinic ID after login so credentials configured for a different clinic fail closed.

## Run procedure

1. Confirm the staging deployment is current and uses the staging Supabase project.
2. Confirm the target clinic contains only synthetic test data and the OWNER/STAFF accounts belong to that clinic.
3. Open **Actions → Guarded Staging Playwright E2E → Run workflow**.
4. Run from `master`, select `yes` for the dedicated staging target, and leave resource mutations disabled for the normal read-only suite.
5. Review the complete Playwright report and deployment logs. Record the workflow run URL and commit SHA in the progress tracker.

The workflow requires a clean HTTPS origin with no embedded credentials, non-default port, path, query, or fragment. It requires an exact host match, explicitly rejects `dental-flow-brown.vercel.app`, validates the clinic UUID, and requires distinct synthetic OWNER and STAFF accounts and their credentials. It does not print secret values. A matching host alone does not prove the deployment uses staging data; independently verify that before dispatch.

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

## Paid billing walkthrough

Run `node --import tsx scripts/staging-billing-walkthrough.ts` in a trusted interactive environment with Chromium installed (`npx playwright install chromium`). The walkthrough targets the immutable billing preview named in the script. Confirm that its Vercel Preview variables point to staging Supabase and Razorpay Test Mode, and that the Razorpay Test Mode webhook is registered at `https://dentalflow-staging-webhook.vercel.app/api/webhooks/razorpay`. Configure the dedicated receiver project with the staging `DATABASE_URL`, staging `SUPABASE_CA_CERT`, Test Mode `RAZORPAY_KEY_ID`, and matching Test Mode `RAZORPAY_WEBHOOK_SECRET` through Vercel's secret environment settings, then redeploy. A deployment-protection login, if required, must be resolved before running.

Before authenticating or creating synthetic data, the runner sends an unsigned request to the dedicated receiver. It requires HTTP 400 with `Invalid webhook signature.` and refuses redirects or unexpected responses. This checks receiver reachability and its configuration gate, not actual database connectivity, provider registration, or successful payment processing.

Supply these values through the runner's secret environment:

- `STAGING_DATABASE_URL` and `SUPABASE_CA_CERT` for the staging pooler and its TLS certificate.
- `STAGING_SUPABASE_ANON_KEY`, `BILLING_TEST_OWNER_EMAIL`, and `BILLING_TEST_OWNER_PASSWORD` for a fresh confirmed synthetic staging user with no clinic or prior trial.
- `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` for the staging merchant's test account.

The browser registers a new clinic, verifies six prices and enrolls in Starter. The runner creates a synthetic patient and advances only its own trial dates to exercise expiry immediately. When the separate Razorpay window opens, complete the **test** payment. The runner matches the processed charge to the successful receipt by subscription, payment ID, amount, and currency. It checks the active Starter plan, its entitlement limits and features, and dashboard access before it schedules a Professional upgrade, and requests period-end cancellation. This verifies scheduling; actual renewal and period-end termination require a later provider event.

Each run consumes the synthetic owner's trial. Preserve the clinic for inspection. If a run stops after checkout, inspect the test subscription in Razorpay and cancel it before retrying with a new synthetic owner. Keep credentials and checkout links out of GitHub logs.
