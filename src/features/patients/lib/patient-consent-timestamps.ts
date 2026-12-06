export function resolvePatientEnabledAtTimestamp(
  enabled: boolean,
  wasPreviouslyEnabled: boolean,
  previousTimestamp: Date | null,
  newlyRecordedTimestamp: Date,
): Date | null {
  if (!enabled) return null;
  if (wasPreviouslyEnabled && previousTimestamp) return previousTimestamp;
  return newlyRecordedTimestamp;
}

export function resolvePatientPortalAccess(
  existing: Readonly<{
    normalizedEmail: string | null;
    portalAccessEnabled: boolean;
    portalAccessEnabledAt: Date | null;
  }>,
  input: Readonly<{
    email: string | null;
    portalAccessEnabled: boolean;
    portalAccessEnabledAt: Date | null;
  }>,
) {
  const enabled =
    input.email !== null &&
    input.email === existing.normalizedEmail &&
    input.portalAccessEnabled;

  return {
    portalAccessEnabled: enabled,
    portalAccessEnabledAt: resolvePatientEnabledAtTimestamp(
      enabled,
      existing.portalAccessEnabled,
      existing.portalAccessEnabledAt,
      input.portalAccessEnabledAt ?? new Date(),
    ),
  };
}
