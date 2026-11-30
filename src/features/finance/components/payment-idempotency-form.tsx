"use client";

import { useCallback, useEffect, useRef } from "react";
import type { ReactNode } from "react";

import { resolvePaymentAttemptKey } from "@/features/finance/lib/payment-idempotency";

type PaymentIdempotencyFormProps = Readonly<{
  action: (formData: FormData) => void | Promise<void>;
  children: ReactNode;
  className: string;
  initialKey: string;
  rotateKey: boolean;
  storageKey: string;
}>;

export function PaymentIdempotencyForm({
  action,
  children,
  className,
  initialKey,
  rotateKey,
  storageKey,
}: PaymentIdempotencyFormProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const currentKeyRef = useRef(initialKey);
  const resolvedRef = useRef(false);

  const resolveKey = useCallback(() => {
    if (resolvedRef.current) return;
    try {
      currentKeyRef.current = resolvePaymentAttemptKey(
        window.localStorage,
        storageKey,
        initialKey,
        rotateKey,
        () => window.crypto.randomUUID(),
      );
    } catch {
      currentKeyRef.current = initialKey;
    }
    if (inputRef.current) inputRef.current.value = currentKeyRef.current;
    resolvedRef.current = true;
  }, [initialKey, rotateKey, storageKey]);

  useEffect(() => {
    resolvedRef.current = false;
    resolveKey();
  }, [resolveKey]);

  return (
    <form action={action} className={className} onSubmit={resolveKey}>
      <input
        defaultValue={initialKey}
        name="idempotencyKey"
        ref={inputRef}
        type="hidden"
      />
      {children}
    </form>
  );
}
