import assert from "node:assert/strict";
import test from "node:test";

import { evaluateLiveness } from "@/lib/health/liveness";

test("liveness reports that the application process can serve requests", () => {
  assert.deepEqual(evaluateLiveness(), {
    status: 200,
    body: { status: "ok" },
  });
});
