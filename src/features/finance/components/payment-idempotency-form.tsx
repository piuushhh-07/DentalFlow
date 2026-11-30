"use client";

import { useEffect, useRef } from "react";
import type { FormEvent, ReactNode } from "react";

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

  const resolveKey = () => {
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
  };

  useEffect(() => {
    resolvedRef.current = false;
    resolveKey();
  }, [initialKey, rotateKey, storageKey]);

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
