import type { PrismaClient } from "@prisma/client";

export const clinicFeatureFlagKeys = [
  "CLINIC_SETUP_GUIDANCE",
  "PLATFORM_CAMPAIGNS",
] as const;

export type ClinicFeatureFlagKey = (typeof clinicFeatureFlagKeys)[number];

export function isClinicFeatureFlagKey(
  value: string,
): value is ClinicFeatureFlagKey {
  return (clinicFeatureFlagKeys as readonly string[]).includes(value);
}

export type ClinicFeatureFlagTransition = {
  flagKey: ClinicFeatureFlagKey;
  enabled: boolean;
  expiresAt: Date | null;
  version: number;
};

export type ClinicFeatureFlagState = {
  enabled: boolean;
  expiresAt: Date | null;
  version: number;
};

export function isClinicFeatureFlagEnabled(
  transition: Pick<ClinicFeatureFlagTransition, "enabled" | "expiresAt"> | null,
  now: Date,
) {
  return (
    transition?.enabled === true &&
    transition.expiresAt !== null &&
    transition.expiresAt > now
  );
}

export function resolveClinicFeatureFlagStates(
  transitions: readonly ClinicFeatureFlagTransition[],
  now: Date,
): Record<ClinicFeatureFlagKey, ClinicFeatureFlagState> {
  const latest = new Map<ClinicFeatureFlagKey, ClinicFeatureFlagTransition>();
  for (const transition of transitions) {
    const current = latest.get(transition.flagKey);
    if (!current || transition.version > current.version) {
      latest.set(transition.flagKey, transition);
    }
  }

  return Object.fromEntries(
    clinicFeatureFlagKeys.map((flagKey) => {
      const transition = latest.get(flagKey) ?? null;
      return [
        flagKey,
        {
          enabled: isClinicFeatureFlagEnabled(transition, now),
          expiresAt: transition?.expiresAt ?? null,
          version: transition?.version ?? 0,
        },
      ];
    }),
  ) as Record<ClinicFeatureFlagKey, ClinicFeatureFlagState>;
}

export async function readClinicFeatureFlagStates(
  db: Pick<PrismaClient, "platformFeatureFlagTransition">,
  clinicId: string,
  now = new Date(),
) {
  const transitions = await db.platformFeatureFlagTransition.findMany({
    where: { clinicId },
    select: { flagKey: true, enabled: true, expiresAt: true, version: true },
    orderBy: { version: "desc" },
  });
  const supportedTransitions: ClinicFeatureFlagTransition[] =
    transitions.flatMap((transition) => {
      const flagKey = transition.flagKey;
      return isClinicFeatureFlagKey(flagKey)
        ? [{ ...transition, flagKey }]
        : [];
    });
  return resolveClinicFeatureFlagStates(supportedTransitions, now);
}
