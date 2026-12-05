import assert from "node:assert/strict";
import test from "node:test";

import { evaluateReadiness } from "@/lib/health/readiness";

test("readiness succeeds when the database probe succeeds", async () => {
  const result = await evaluateReadiness(async () => 1);

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, {
    status: "ok",
    checks: { database: "ok" },
  });
});

test("readiness fails closed without exposing database error details", async () => {
  const result = await evaluateReadiness(async () => {
    throw new Error("postgres://private-host:5432/secret-database");
  });

  assert.equal(result.status, 503);
  assert.deepEqual(result.body, {
    status: "degraded",
    checks: { database: "unavailable" },
  });
  assert.equal(JSON.stringify(result.body).includes("private-host"), false);
});

test("readiness fails closed when the database probe exceeds its timeout", async () => {
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  const result = await Promise.race([
    evaluateReadiness(() => new Promise<never>(() => {}), 10),
    new Promise<never>((_, reject) => {
      watchdog = setTimeout(
        () => reject(new Error("Readiness probe did not time out.")),
        1_000,
      );
    }),
  ]).finally(() => {
    if (watchdog) clearTimeout(watchdog);
  });

  assert.equal(result.status, 503);
  assert.deepEqual(result.body, {
    status: "degraded",
    checks: { database: "unavailable" },
  });
});

test("failure telemetry distinguishes the deadline and transaction entry without logging error details", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  await evaluateReadiness(async () => 1);
  assert.equal(warn.mock.callCount(), 0);
  await evaluateReadiness(async () => {
    throw new Error("private connection details");
  });
  await evaluateReadiness(async (entered) => {
    entered();
    return new Promise<never>(() => {});
  }, 5);
  assert.equal(warn.mock.callCount(), 2);
  for (const [index, outcome, transactionStarted] of [
    [0, "probe_error", false],
    [1, "deadline", true],
  ] as const) {
    const [label, fields] = warn.mock.calls[index].arguments;
    assert.equal(label, "[database-readiness]");
    assert.ok(Number.isInteger(fields.elapsedMs) && fields.elapsedMs >= 0);
    assert.deepEqual(fields, {
      outcome,
      ...(outcome === "probe_error" ? { category: "unclassified" } : {}),
      transactionStarted,
      elapsedMs: fields.elapsedMs,
    });
  }
});

test("probe error categories only report recognized codes as fixed labels", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  for (const [code, category] of [
    ["28P01", "authentication"],
    ["P1001", "connection"],
    ["ETIMEDOUT", "connection_timeout"],
    ["P2024", "pool_timeout"],
    ["P2028", "transaction"],
    ["CERT_HAS_EXPIRED", "certificate"],
    ["private-provider-value", "unclassified"],
  ]) {
    const result = await evaluateReadiness(async () => {
      throw Object.assign(new Error("private-message"), { code });
    });
    assert.equal(result.status, 503);
    const fields = warn.mock.calls.at(-1)?.arguments[1];
    assert.equal(fields.category, category);
    assert.doesNotMatch(JSON.stringify([fields, result]), /private-/);
  }
});
