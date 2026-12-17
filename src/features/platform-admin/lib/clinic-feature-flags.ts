import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { platformAdminIds } from "./authorization";
import {
  clinicFeatureFlagKeys,
  isClinicFeatureFlagEnabled,
  type ClinicFeatureFlagKey,
} from "../../feature-flags/lib/clinic-feature-flags";

const reasons = ["PILOT", "EXPANSION", "PAUSE", "COMPLETED"] as const;
const indiaDayMilliseconds = 86_400_000;

const inputSchema = z
  .object({
    clinicId: z.string().uuid(),
    flagKey: z.enum(clinicFeatureFlagKeys),
    expectedVersion: z.number().int().nonnegative(),
    wasEnabled: z.boolean(),
    enabled: z.boolean(),
    expiresOn: z.string(),
    reason: z.enum(reasons),
    confirmed: z.literal(true),
  })
  .strict();

export type ClinicFeatureFlagTransitionInput = {
  clinicId: string;
  flagKey: ClinicFeatureFlagKey;
  expectedVersion: number;
  wasEnabled: boolean;
  enabled: boolean;
  expiresAt: Date | null;
  reason: (typeof reasons)[number];
};

function indiaEndOfDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const timestamp = Date.parse(`${value}T23:59:59.999+05:30`);
  const indiaDate = new Date(timestamp + 19_800_000);
  if (
    !Number.isFinite(timestamp) ||
    !Number.isFinite(indiaDate.getTime()) ||
    indiaDate.toISOString().slice(0, 10) !== value
  ) {
    return null;
  }
  return new Date(timestamp);
}

export function parseClinicFeatureFlagTransitionInput(
  value: unknown,
  now = new Date(),
) {
  if (!Number.isFinite(now.getTime())) return { success: false as const };
  const parsed = inputSchema.safeParse(value);
  if (!parsed.success) return { success: false as const };

  const { enabled, expiresOn, reason } = parsed.data;
  const expiresAt = enabled ? indiaEndOfDay(expiresOn) : null;
  const allowedReasons = enabled
    ? (["PILOT", "EXPANSION"] as const)
    : (["PAUSE", "COMPLETED"] as const);
  if (enabled && !expiresAt) return { success: false as const };
  if (
    enabled &&
    expiresAt &&
    (expiresAt.getTime() <= now.getTime() ||
      expiresAt.getTime() > now.getTime() + 90 * indiaDayMilliseconds)
  ) {
    return { success: false as const };
  }
  if (
    (!enabled && expiresOn !== "") ||
    !(allowedReasons as readonly string[]).includes(reason)
  ) {
    return { success: false as const };
  }

  return {
    success: true as const,
    data: {
      clinicId: parsed.data.clinicId,
      flagKey: parsed.data.flagKey,
      expectedVersion: parsed.data.expectedVersion,
      wasEnabled: parsed.data.wasEnabled,
      enabled,
      expiresAt,
      reason,
    } satisfies ClinicFeatureFlagTransitionInput,
  };
}

type OperatorEnvironment = Record<string, string | undefined>;

export function clinicFeatureFlagOperatorIds(env: OperatorEnvironment) {
  if (env.DENTALFLOW_PLATFORM_FEATURE_FLAGS_ENABLED !== "true") return [];
  const administrators = platformAdminIds(env);
  const configured = (env.DENTALFLOW_PLATFORM_FEATURE_FLAGS_USER_IDS ?? "")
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

type ClinicFeatureFlagTransaction = Pick<
  Prisma.TransactionClient,
  "$queryRaw" | "platformFeatureFlagTransition"
>;

export type ClinicFeatureFlagTransitionOutcome =
  "updated" | "not-found" | "denied" | "stale";

export async function transitionClinicFeatureFlag(
  tx: ClinicFeatureFlagTransaction,
  actorUserId: string,
  input: ClinicFeatureFlagTransitionInput,
  now = new Date(),
): Promise<ClinicFeatureFlagTransitionOutcome> {
  if (!Number.isFinite(now.getTime())) return "stale";
  const grants = await tx.$queryRaw<Array<{ userId: string }>>`
    SELECT "userId" FROM public.platform_operator_grants
    WHERE "userId" = ${actorUserId}::uuid
      AND role = 'VIEWER' AND "revokedAt" IS NULL
    FOR UPDATE
  `;
  if (grants.length !== 1) return "denied";

  const clinics = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM public.clinics
    WHERE id = ${input.clinicId}::uuid
    FOR UPDATE
  `;
  if (clinics.length !== 1) return "not-found";

  const latest = await tx.platformFeatureFlagTransition.findFirst({
    where: { clinicId: input.clinicId, flagKey: input.flagKey },
    orderBy: { version: "desc" },
    select: { version: true, enabled: true, expiresAt: true },
  });
  const version = latest?.version ?? 0;
  const enabled = isClinicFeatureFlagEnabled(latest, now);
  if (
    version !== input.expectedVersion ||
    enabled !== input.wasEnabled ||
    enabled === input.enabled
  ) {
    return "stale";
  }

  await tx.platformFeatureFlagTransition.create({
    data: {
      clinicId: input.clinicId,
      flagKey: input.flagKey,
      actorUserId,
      version: version + 1,
      enabled: input.enabled,
      expiresAt: input.expiresAt,
      reason: input.reason,
    },
    select: { id: true },
  });
  return "updated";
}
