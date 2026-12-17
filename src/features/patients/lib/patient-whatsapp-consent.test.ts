import assert from "node:assert/strict";
import test from "node:test";

import { resolvePatientWhatsAppConsent } from "./patient-consent-timestamps";

test("a changed contact number clears old WhatsApp consent even if checked", () => {
  const existing = {
    normalizedPhone: "+919876543210",
    whatsappOptIn: true,
    whatsappOptedInAt: new Date("2026-12-01T00:00:00Z"),
  };
  const input = {
    phoneNumber: "+919876543211",
    whatsappOptIn: true,
    whatsappOptedInAt: new Date("2026-12-17T00:00:00Z"),
  };
  assert.deepEqual(resolvePatientWhatsAppConsent(existing, input), {
    whatsappOptIn: false,
    whatsappOptedInAt: null,
  });
  assert.deepEqual(
    resolvePatientWhatsAppConsent(existing, {
      ...input,
      phoneNumber: existing.normalizedPhone,
    }),
    {
      whatsappOptIn: true,
      whatsappOptedInAt: existing.whatsappOptedInAt,
    },
  );
  assert.deepEqual(
    resolvePatientWhatsAppConsent(
      {
        normalizedPhone: input.phoneNumber,
        whatsappOptIn: false,
        whatsappOptedInAt: null,
      },
      input,
    ),
    {
      whatsappOptIn: true,
      whatsappOptedInAt: input.whatsappOptedInAt,
    },
  );
});
