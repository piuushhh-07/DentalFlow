import { z } from "zod";

const offerSchema = z
  .object({
    entity: z.literal("offer"),
    id: z.string().regex(/^offer_[A-Za-z0-9]+$/),
    status: z.string(),
    currency: z.string(),
    starts_at: z.string().regex(/^\d+$/),
    ends_at: z.string().regex(/^\d+$/),
    redemption_type: z.string().optional(),
    subscription_offer_type: z.string().optional(),
    rules: z.object({
      items: z.array(
        z.object({
          benefits: z.object({
            items: z.array(
              z.object({
                type: z.string(),
                applicable_on: z.string(),
                unit: z.string(),
                value: z.string(),
                max_benefit_value: z.string().optional(),
              }),
            ),
          }),
        }),
      ),
    }),
  })
  .passthrough();

const catalogSchema = z
  .object({
    entity: z.literal("collection"),
    items: z.array(z.unknown()),
    has_more: z.boolean(),
  })
  .passthrough();

export type VerifiedRazorpaySubscriptionOffer = Readonly<{
  id: string;
  percentage: number;
  startsAt: Date;
  endsAt: Date;
}>;

export function parseRazorpaySubscriptionOffer(
  value: unknown,
  expectedId: string,
  now = new Date(),
): VerifiedRazorpaySubscriptionOffer | null {
  const parsed = offerSchema.safeParse(value);
  if (!parsed.success) return null;
  const offer = parsed.data;
  const benefit =
    offer.rules.items.length === 1 &&
    offer.rules.items[0].benefits.items.length === 1
      ? offer.rules.items[0].benefits.items[0]
      : null;
  const startsAt = new Date(Number(offer.starts_at) * 1000);
  const endsAt = new Date(Number(offer.ends_at) * 1000);
  const duration = offer.redemption_type ?? offer.subscription_offer_type ?? "";
  const percentage = Number(benefit?.value);

  if (
    offer.id !== expectedId ||
    offer.status !== "ACTIVE" ||
    offer.currency !== "INR" ||
    !Number.isFinite(+startsAt) ||
    !Number.isFinite(+endsAt) ||
    startsAt > now ||
    endsAt <= now ||
    !["SINGLE_USE", "single_use"].includes(duration) ||
    !benefit ||
    benefit.type !== "instant_discount" ||
    benefit.applicable_on !== "cart" ||
    benefit.unit !== "PERCENTAGE" ||
    !Number.isInteger(percentage) ||
    percentage < 1 ||
    percentage > 50 ||
    benefit.max_benefit_value !== undefined
  ) {
    return null;
  }

  return { id: offer.id, percentage, startsAt, endsAt };
}

export function findRazorpaySubscriptionOffer(
  catalog: unknown,
  expectedId: string,
  now = new Date(),
) {
  const parsed = catalogSchema.safeParse(catalog);
  if (!parsed.success) return null;
  const match = parsed.data.items.find(
    (item) =>
      typeof item === "object" &&
      item !== null &&
      "id" in item &&
      item.id === expectedId,
  );
  return match ? parseRazorpaySubscriptionOffer(match, expectedId, now) : null;
}
