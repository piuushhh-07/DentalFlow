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

export function resolvePatientWhatsAppConsent(
  existing: Readonly<{
    normalizedPhone: string;
    whatsappOptIn: boolean;
    whatsappOptedInAt: Date | null;
  }>,
  input: Readonly<{
    phoneNumber: string;
    whatsappOptIn: boolean;
    whatsappOptedInAt: Date | null;
  }>,
) {
  // Consent to contact an old number must not authorize a new number.
  const enabled =
    input.whatsappOptIn && input.phoneNumber === existing.normalizedPhone;
  return {
    whatsappOptIn: enabled,
    whatsappOptedInAt: resolvePatientEnabledAtTimestamp(
      enabled,
      existing.whatsappOptIn,
      existing.whatsappOptedInAt,
      input.whatsappOptedInAt ?? new Date(),
    ),
  };
}
