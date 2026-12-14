-- Read-only, isolated staging only. One row per cancelled walkthrough trial.
-- Compare the plan and timestamps with the run. Never export payloads or IDs.
SELECT v.code AS plan,
       s."trialStartedAt" AT TIME ZONE 'Asia/Kolkata' AS trial_started_ist,
       s."cancelledAt" AT TIME ZONE 'Asia/Kolkata' AS cancelled_ist,
       s."trialEndsAt" AT TIME ZONE 'Asia/Kolkata' AS scheduled_fee_ist,
       (b.consent @> jsonb_build_object(
          'accepted', true, 'termsVersion', 'autopay-v1',
          'planVersionId', v.id, 'currency', v.currency,
          'amountMinor', v."amountMinor", 'interval', v.interval,
          'intervalCount', v."intervalCount",
          'firstChargeAt', extract(epoch FROM s."trialEndsAt") * 1000,
          'checkoutExpiresAt', (extract(epoch FROM s."trialEndsAt") - 604800) * 1000
        ) AND b."claimedAt" <= s."trialStartedAt"
          AND s."trialEndsAt" - s."trialStartedAt" >= interval '7 days'
       ) IS TRUE AS terms_match,
       (NOT s."cancelAtPeriodEnd" AND s."cancelledAt" >= s."trialStartedAt"
         AND s."cancelledAt" < s."trialEndsAt") IS TRUE AS cancelled_before_fee,
       (SELECT count(*) FROM public.billing_payments p
        WHERE p."subscriptionId" = s.id) AS payment_rows,
       events.received, events.processed_in_window
FROM public.billing_trial_claims b
JOIN public.clinics c ON c.id = b."clinicId"
JOIN public.clinic_subscriptions s ON s."clinicId" = b."clinicId"
  AND s.id::text = b.consent->>'subscriptionId'
JOIN public.billing_plan_versions v ON v.id = s."planVersionId"
CROSS JOIN LATERAL (
  SELECT count(*) AS received,
         count(*) FILTER (
           WHERE e.status = 'PROCESSED' AND e."processedAt" IS NOT NULL
             AND e.payload #>> '{subscription,status}' = 'cancelled'
             AND e.payload #>> '{subscription,planId}' = v."providerPlanId"
             AND e."eventCreatedAt" >= s."trialStartedAt"
             AND e."eventCreatedAt" < s."trialEndsAt"
         ) AS processed_in_window
  FROM public.billing_webhook_events e
  WHERE e."eventType" = 'subscription.cancelled'
    AND e.payload #>> '{subscription,id}' = s."providerSubscriptionId"
) events
WHERE c.name ~ '^Synthetic billing [a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
  AND v.code ~ '^(STARTER|PROFESSIONAL|CLINIC_PLUS)_(MONTHLY|ANNUAL)$'
  AND s.status = 'CANCELLED' AND s."trialStartedAt" IS NOT NULL
  AND s."providerSubscriptionId" IS NOT NULL
ORDER BY s."trialStartedAt" DESC;
