import assert from "node:assert/strict";
import { test } from "node:test";

import { supportTicketInput } from "./ticket-validation";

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
