import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(
  new URL("./whatsapp-automation.ts", import.meta.url),
  "utf8",
);

test("WhatsApp reminders recheck clinic suspension immediately before delivery", () => {
  const providerCall = source.indexOf(
    "const providerMessageId = await sendWhatsAppTemplateMessage",
  );
  const suspensionCheck = source.lastIndexOf(
    "if (await isClinicSuspended(prisma, appointment.clinicId))",
    providerCall,
  );
  const messageSnapshot = source.lastIndexOf(
    "recipientPhoneSnapshot: stillEligible.patient.phoneNumber",
    providerCall,
  );

  assert.ok(messageSnapshot >= 0);
  assert.ok(suspensionCheck > messageSnapshot);
  assert.ok(providerCall > suspensionCheck);
  assert.match(
    source.slice(suspensionCheck, providerCall),
    /status: MessageLogStatus\.AUTOMATIC_SEND_FAILED/,
  );
  assert.match(
    source.slice(suspensionCheck, providerCall),
    /deliveryFailureCode: "ELIGIBILITY_CHANGED_BEFORE_DELIVERY"/,
  );
  assert.match(source.slice(suspensionCheck, providerCall), /skipped \+= 1/);
});
