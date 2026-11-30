export type PaymentAttemptStorage = Pick<Storage, "getItem" | "setItem">;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function shouldRotatePaymentAttemptKey(status?: string): boolean {
  return [
    "payment-recorded",
    "payment-already-recorded",
    "payment-idempotency-conflict",
    "overpayment",
    "future-payment",
    "void-bill",
    "upgrade-required",
    "subscription-restricted",
    "payment-error",
  ].includes(status ?? "");
}

export function resolvePaymentAttemptKey(
  storage: PaymentAttemptStorage,
  storageKey: string,
  initialKey: string,
  rotate: boolean,
  createKey: () => string,
): string {
  const storedKey = storage.getItem(storageKey);
  let key = initialKey;

  if (rotate) {
    key = createKey();
  } else if (storedKey && uuidPattern.test(storedKey)) {
    key = storedKey;
  } else if (storedKey !== null) {
    key = createKey();
  }

  storage.setItem(storageKey, key);
  return key;
}
