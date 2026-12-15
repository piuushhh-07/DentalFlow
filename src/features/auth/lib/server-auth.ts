import "server-only";

import { ClinicRole } from "@prisma/client";
import { redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod";

import { readClinicSubscriptionAccess } from "@/features/billing/lib/subscription-access";
import { canUsePaidEntitlements } from "@/features/billing/lib/billing-validation";
import { prisma } from "@/lib/db/prisma";
import { measureServerOperation } from "@/lib/performance/server-timing";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  isExpectedUnauthenticatedAuthError,
  resolveAuthenticatedUser,
} from "@/features/auth/lib/auth-session";
import {
  authorizeClinicMembership,
  authorizeClinicRole,
  type VerifiedClinicMembership,
} from "@/features/auth/lib/authorization";
import { isClinicSuspended } from "@/features/clinic-access/lib/access-state";

const clinicIdSchema = z.string().uuid();

export const getAuthenticatedUser = cache(
  async function getAuthenticatedUser() {
    const supabase = await createSupabaseServerClient();

    const result = await measureServerOperation("auth.supabase.get_user", () =>
      supabase.auth.getUser().catch((error: unknown) => {
        if (isExpectedUnauthenticatedAuthError(error)) {
          redirect("/login");
        }

        throw new Error("Unable to verify the Supabase session.", {
          cause: error,
        });
      }),
    );

    const user = resolveAuthenticatedUser(result.data.user, result.error);

    if (!user) {
      redirect("/login");
    }

    return user;
  },
);

type ClinicMembershipOptions = Readonly<{
  allowUnpaid?: boolean;
  allowSuspended?: boolean;
}>;

export const requireClinicMembership = cache(
  async function requireClinicMembership(
    requestedClinicId: string,
    options: ClinicMembershipOptions = {},
  ): Promise<VerifiedClinicMembership> {
    const parsedClinicId = clinicIdSchema.safeParse(requestedClinicId);

    if (!parsedClinicId.success) {
      throw new Error("A valid clinic selection is required.");
    }

    const user = await getAuthenticatedUser();
    const membership = await measureServerOperation(
      "auth.clinic_membership",
      () =>
        prisma.clinicMembership.findFirst({
          where: {
            userId: user.id,
            clinicId: parsedClinicId.data,
            active: true,
            revokedAt: null,
          },
          select: {
            userId: true,
            clinicId: true,
            role: true,
            active: true,
            revokedAt: true,
          },
        }),
    );

    const verifiedMembership = authorizeClinicMembership(
      user.id,
      parsedClinicId.data,
      membership,
    );

    if (
      !options.allowSuspended &&
      (await isClinicSuspended(prisma, verifiedMembership.clinicId))
    ) {
      redirect(`/clinic/${verifiedMembership.clinicId}/suspended`);
    }

    if (!options.allowUnpaid) {
      const subscription = await readClinicSubscriptionAccess(
        prisma,
        verifiedMembership.clinicId,
      );

      if (!canUsePaidEntitlements(subscription)) {
        redirect(`/clinic/${verifiedMembership.clinicId}/billing?required=1`);
      }
    }

    return verifiedMembership;
  },
);

export async function requireClinicRole(
  requestedClinicId: string,
  allowedRoles: readonly ClinicRole[],
  options: ClinicMembershipOptions = {},
): Promise<VerifiedClinicMembership> {
  return authorizeClinicRole(
    await requireClinicMembership(requestedClinicId, options),
    allowedRoles,
  );
}
