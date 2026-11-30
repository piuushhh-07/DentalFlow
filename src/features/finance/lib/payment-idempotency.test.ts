import assert from "node:assert/strict";
import test from "node:test";

import {
  resolvePaymentAttemptKey,
  shouldRotatePaymentAttemptKey,
} from "./payment-idempotency";

function createMemoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(values.keys())[index] ?? null;
    },
    removeItem(key: string) {
      values.delete(key);
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
  };
}

test("reuses a payment attempt key across page reloads and navigation", () => {
  const storage = createMemoryStorage();
  const firstKey = "11111111-1111-4111-8111-111111111111";

  const firstPageKey = resolvePaymentAttemptKey(
    storage,
    "clinic:bill:1",
    firstKey,
    false,
    () => "33333333-3333-4333-8333-333333333333",
  );
  const reloadedPageKey = resolvePaymentAttemptKey(
    storage,
    "clinic:bill:1",
    "22222222-2222-4222-8222-222222222222",
    false,
    () => "33333333-3333-4333-8333-333333333333",
  );

  assert.equal(firstPageKey, firstKey);
  assert.equal(reloadedPageKey, firstPageKey);
});

test("creates a fresh key after a completed or duplicate payment", () => {
  const storage = createMemoryStorage();
  storage.setItem("clinic:payout:1", "11111111-1111-4111-8111-111111111111");

  const nextKey = resolvePaymentAttemptKey(
    storage,
    "clinic:payout:1",
    "22222222-2222-4222-8222-222222222222",
    true,
    () => "33333333-3333-4333-8333-333333333333",
  );

  assert.equal(nextKey, "33333333-3333-4333-8333-333333333333");
  assert.equal(storage.getItem("clinic:payout:1"), nextKey);
});

test("replaces malformed browser storage values with a new UUID", () => {
  const storage = createMemoryStorage();
  storage.setItem("clinic:bill:2", "not-a-uuid");

  const nextKey = resolvePaymentAttemptKey(
    storage,
    "clinic:bill:2",
    "22222222-2222-4222-8222-222222222222",
    false,
    () => "33333333-3333-4333-8333-333333333333",
  );

  assert.equal(nextKey, "33333333-3333-4333-8333-333333333333");
});

test(
  "rotates only after a confirmed, duplicate, or conflicting attempt",
  () => {
    assert.equal(shouldRotatePaymentAttemptKey("payment-recorded"), true);
    assert.equal(
      shouldRotatePaymentAttemptKey("payment-already-recorded"),
      true,
    );
    assert.equal(
      shouldRotatePaymentAttemptKey("payment-idempotency-conflict"),
      true,
    );
    assert.equal(shouldRotatePaymentAttemptKey("overpayment"), true);
    assert.equal(shouldRotatePaymentAttemptKey("future-payment"), true);
    assert.equal(shouldRotatePaymentAttemptKey("void-bill"), true);
    assert.equal(shouldRotatePaymentAttemptKey("upgrade-required"), true);
    assert.equal(
      shouldRotatePaymentAttemptKey("subscription-restricted"),
      true,
    );
    assert.equal(shouldRotatePaymentAttemptKey("payment-error"), true);
    assert.equal(shouldRotatePaymentAttemptKey("created"), false);
  },
);
