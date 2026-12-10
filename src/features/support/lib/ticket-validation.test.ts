import assert from "node:assert/strict";
import { test } from "node:test";

import { supportTicketInput } from "./ticket-validation";
import { supportTicketsEnabled } from "./ticket-repository";

test("support intake accepts only structured categories and priorities", () => {
  const input = { category: "TECHNICAL", priority: "NORMAL" };
  assert.deepEqual(supportTicketInput.parse(input), input);
  for (const invalid of [
    { ...input, category: "OTHER" },
    { ...input, priority: "CRITICAL" },
    { ...input, clinicId: "untrusted" },
    { ...input, requesterUserId: "untrusted" },
    { ...input, status: "CLOSED" },
    { ...input, description: "patient data" },
  ]) {
    assert.equal(supportTicketInput.safeParse(invalid).success, false);
  }
});

test("ticket intake remains disabled unless explicitly enabled", () => {
  assert.equal(supportTicketsEnabled({}), false);
  assert.equal(
    supportTicketsEnabled({ DENTALFLOW_SUPPORT_TICKETS_ENABLED: "1" }),
    false,
  );
  assert.equal(
    supportTicketsEnabled({ DENTALFLOW_SUPPORT_TICKETS_ENABLED: "true" }),
    true,
  );
});
