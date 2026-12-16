import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { platformAdminIds } from "./authorization";

export const clinicSuspensionReasons = [
  "SECURITY",
  "POLICY",
  "OWNER_REQUEST",
] as const;
export const clinicReactivationReasons = ["RESOLVED", "OWNER_REQUEST"] as const;

export const clinicAccessTransitionInput = z
  .object({
    clinicId: z.string().uuid(),
    expectedVersion: z.number().int().nonnegative(),
    wasSuspended: z.boolean(),
    suspended: z.boolean(),
    reason: z.enum([...clinicSuspensionReasons, ...clinicReactivationReasons]),
    confirmed: z.literal(true),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.wasSuspended === input.suspended) {
      context.addIssue({
        code: "custom",
        path: ["suspended"],
        message: "The requested access state must change.",
      });
    }
    const allowedReasons = input.suspended
      ? clinicSuspensionReasons
      : clinicReactivationReasons;
    if (!(allowedReasons as readonly string[]).includes(input.reason)) {
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "Choose a reason that matches the access change.",
      });
    }
  });

export type ClinicAccessTransitionInput = z.infer<
  typeof clinicAccessTransitionInput
>;
export type ClinicAccessTransitionOutcome =
  "updated" | "not-found" | "denied" | "stale";

type ClinicAccessOperatorEnvironment = Record<string, string | undefined>;

export function clinicAccessOperatorIds(env: ClinicAccessOperatorEnvironment) {
  if (env.DENTALFLOW_PLATFORM_CLINIC_ACCESS_ENABLED !== "true") return [];
  const administrators = platformAdminIds(env);
  const configured = (env.DENTALFLOW_PLATFORM_CLINIC_ACCESS_USER_IDS ?? "")
    .split(",")
    .map((value) => value.trim());
  if (
    !configured.length ||
    configured.some((id) => !id || !administrators.includes(id))
  ) {
    return [];
  }
  return Array.from(new Set(configured));
}

type ClinicAccessTransaction = Pick<
  Prisma.TransactionClient,
  "$queryRaw" | "clinicAccessTransition"
>;

export async function transitionClinicAccess(
  tx: ClinicAccessTransaction,
  actorUserId: string,
  input: ClinicAccessTransitionInput,
): Promise<ClinicAccessTransitionOutcome> {
  const parsed = clinicAccessTransitionInput.parse(input);

  const grants = await tx.$queryRaw<Array<{ userId: string }>>`
    SELECT "userId" FROM public.platform_operator_grants
    WHERE "userId" = ${actorUserId}::uuid
      AND role = 'VIEWER' AND "revokedAt" IS NULL
    FOR UPDATE
  `;
  if (grants.length !== 1) return "denied";

  const clinics = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM public.clinics
    WHERE id = ${parsed.clinicId}::uuid
    FOR UPDATE
  `;
  if (clinics.length !== 1) return "not-found";

  const latest = await tx.clinicAccessTransition.findFirst({
    where: { clinicId: parsed.clinicId },
    orderBy: { version: "desc" },
    select: { version: true, toSuspended: true },
  });
  const version = latest?.version ?? 0;
  const suspended = latest?.toSuspended ?? false;
  if (
    version !== parsed.expectedVersion ||
    suspended !== parsed.wasSuspended ||
    suspended === parsed.suspended
  ) {
    return "stale";
  }

  await tx.clinicAccessTransition.create({
    data: {
      clinicId: parsed.clinicId,
      actorUserId,
      version: version + 1,
      fromSuspended: suspended,
      toSuspended: parsed.suspended,
      reason: parsed.reason,
    },
    select: { id: true },
  });
  return "updated";
}
