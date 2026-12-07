import assert from "node:assert/strict";
import test from "node:test";
import {
  cancellationEmailIntent,
  paymentEmailIntent,
  reminderEmailIntent,
} from "./billing-email-intent";
import type { BillingReminderData } from "./billing-reminder";

const scope = {
  clinicId: "00000000-0000-4000-8000-000000000001",
  subscriptionId: "00000000-0000-4000-8000-000000000002",
};
const now = new Date("2026-12-07T00:00:00Z");
const date = new Date("2026-12-08T00:00:00Z");
const reminder: BillingReminderData = {
  kind: "FIRST_CHARGE",
  title: "Untrusted title",
  detail: "Untrusted detail",
  date,
  amountMinor: 49900,
  currency: "INR",
};

test("reminder keys are stable across polls but change with billing periods", () => {
  const first = reminderEmailIntent(scope, reminder, now);
  assert.ok(first);
  const repeat = reminderEmailIntent(
    scope,
    reminder,
    new Date(+now + 60000),
  );
  assert.equal(first.key, repeat?.key);
  assert.match(first.text, /INR 499.00/);
  assert.doesNotMatch(first.text, /Untrusted/);
  assert.notEqual(
    first.key,
    reminderEmailIntent(
      scope,
      { ...reminder, date: new Date(+date + 60000) },
      now,
    )?.key,
  );
  assert.equal(reminderEmailIntent(scope, reminder, date), null);
  assert.equal(
    reminderEmailIntent(scope, { ...reminder, amountMinor: null }, now),
    null,
  );
});

test("legacy and recovery notices do not promise charges or access", () => {
  const legacy = reminderEmailIntent(
    scope,
    { ...reminder, kind: "TRIAL_END", amountMinor: null },
    now,
  );
  assert.match(legacy?.text ?? "", /No automatic charge/);
  const recovery = reminderEmailIntent(
    scope,
    { ...reminder, kind: "RECOVERY", amountMinor: null },
    date,
  );
  assert.match(recovery?.text ?? "", /not guaranteed/);
  assert.equal(
    reminderEmailIntent(scope, { ...reminder, date: null }, now),
    null,
  );
});

test("payment intents are scoped and distinguish failure from success", () => {
  const payment = {
    ...scope,
    id: "00000000-0000-4000-8000-000000000003",
    status: "FAILED",
    amountMinor: 49900,
    currency: "INR",
    paidAt: null,
  };
  const failed = paymentEmailIntent(scope, payment);
  assert.ok(failed);
  assert.equal(failed.key, paymentEmailIntent(scope, payment)?.key);
  const success = paymentEmailIntent(scope, {
    ...payment,
    status: "SUCCEEDED",
    paidAt: date,
  });
  assert.ok(success);
  assert.notEqual(failed.key, success.key);
  assert.equal(
    paymentEmailIntent(scope, { ...payment, status: "SUCCEEDED" }),
    null,
  );
  assert.equal(
    paymentEmailIntent(scope, { ...payment, clinicId: payment.id }),
    null,
  );
  assert.equal(
    paymentEmailIntent(scope, { ...payment, status: "REFUNDED" }),
    null,
  );
});

test("cancellation email requires confirmed cancellation and a timestamp", () => {
  assert.equal(cancellationEmailIntent(scope, "ACTIVE", date), null);
  assert.equal(cancellationEmailIntent(scope, "CANCELLED", null), null);
  assert.ok(cancellationEmailIntent(scope, "CANCELLED", date));
});
