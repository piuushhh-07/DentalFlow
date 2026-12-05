import { z } from "zod";

const chargePayload = z.object({
  subscription: z.object({ id: z.string() }),
  payment: z.object({
    id: z.string(),
    status: z.literal("captured"),
    amount: z.number().int(),
    currency: z.string(),
  }),
});

export function matchesCapturedCharge(
  payload: unknown,
  providerSubscriptionId: string,
  receipt: { providerPaymentId: string; amountMinor: number; currency: string },
) {
  const charge = chargePayload.safeParse(payload);
  if (!charge.success) return false;
  const { subscription, payment } = charge.data;
  return (
    subscription.id === providerSubscriptionId &&
    payment.id === receipt.providerPaymentId &&
    payment.amount === receipt.amountMinor &&
    payment.currency === receipt.currency
  );
}
