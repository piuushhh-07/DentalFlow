import "server-only";

import { createSupabaseAdminClient } from "@/features/auth/lib/supabase-admin";
import { prisma } from "@/lib/db/prisma";
import { resolveBillingDelivery } from "./billing-delivery-recipient";

export async function prepareBillingDelivery(
  claim: Parameters<typeof resolveBillingDelivery>[1],
) {
  const admin = createSupabaseAdminClient();
  return resolveBillingDelivery(prisma, claim, async (userId) => {
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error) {
      if (error.status === 404) return null;
      throw new Error("Billing recipient verification unavailable.");
    }
    return data.user;
  });
}
