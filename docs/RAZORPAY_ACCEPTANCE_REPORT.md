# DentalFlow Razorpay acceptance report

## Preserved commercial terms

| Plan         | Monthly |  Yearly |
| ------------ | ------: | ------: |
| Starter      |    ₹499 |  ₹4,999 |
| Professional |    ₹999 |  ₹9,999 |
| Clinic Plus  |  ₹1,499 | ₹14,999 |

Seven-day scheduled trial behavior and existing accepted mandates are preserved.

## Synthetic verification

- 19/19 staging charge, plan and webhook-preflight tests pass.
- 3/3 local billing reconciliation tests pass.
- Synthetic tests cover cancellation, first capture, renewal, mismatches,
  duplicate/out-of-order records, grace and entitlement fixtures.
- These tests do not prove provider behavior or settlement.

## Hosted acceptance matrix

| Case                    | Status                              | Evidence required                                    |
| ----------------------- | ----------------------------------- | ---------------------------------------------------- |
| All six plan variants   | IMPLEMENTED — VERIFICATION REQUIRED | Provider plan ID, currency, interval and exact price |
| Mandate authorization   | BLOCKED — EXTERNAL SERVICE          | Signed authorization event and provider lookup       |
| Seven-day trial         | IMPLEMENTED — VERIFICATION REQUIRED | Scheduled provider and local trial timestamps        |
| Cancel before first fee | BLOCKED — EXTERNAL SERVICE          | Cancellation lookup and processed signed event       |
| First captured charge   | BLOCKED — EXTERNAL SERVICE          | Captured payment, webhook and local billing period   |
| Renewal                 | BLOCKED — EXTERNAL SERVICE          | Subsequent captured payment and webhook              |
| Upgrade/downgrade       | IMPLEMENTED — VERIFICATION REQUIRED | Provider confirmation and entitlement dates          |
| Failed renewal/grace    | IMPLEMENTED — VERIFICATION REQUIRED | Signed failure event and fixed grace outcome         |
| Period-end cancellation | IMPLEMENTED — VERIFICATION REQUIRED | Confirmed schedule and terminal provider status      |
| Refund/reconciliation   | INCOMPLETE                          | Verified refund and settlement/provider evidence     |

No checkout, mandate, live payment or provider transaction was initiated.
