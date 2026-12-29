import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  runProductionHealthChecks,
  verifiedProductionOrigin,
} from "./production-health-monitor.mjs";
import {
  checkMonitorCadence,
  describeMonitorCadence,
  evaluateMonitorCadence,
} from "./production-monitor-cadence.mjs";

function response(status, body, headers = { "cache-control": "no-store" }) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json", ...headers }),
    async json() {
      return body;
    },
  };
}

test("checks liveness and database readiness with bounded, non-redirecting requests", async () => {
  const requests = [];
  const logs = [];

  await runProductionHealthChecks({
    baseUrl: "https://dentalflow.example",
    timeoutMs: 250,
    log: (message) => logs.push(message),
    fetchImpl: async (url, options) => {
      requests.push({ url: url.toString(), options });
      return requests.length === 1
        ? response(200, { status: "ok" })
        : response(200, { status: "ok", checks: { database: "ok" } });
    },
  });

  assert.deepEqual(
    requests.map(({ url }) => url),
    [
      "https://dentalflow.example/api/health/live",
      "https://dentalflow.example/api/health",
    ],
  );
  for (const { options } of requests) {
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.accept, "application/json");
    assert.equal(options.headers["cache-control"], "no-cache, no-store");
    assert.equal(options.cache, "no-store");
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(options.signal.aborted, false);
  }
  assert.equal(logs.length, 2);
  for (const message of logs) {
    assert.match(
      message,
      /^PASS \/api\/health(?:\/live)? \(HTTP 200, \d+ms\)$/,
    );
  }
});

test("checks readiness even when liveness fails and reports both failures", async () => {
  let calls = 0;

  await assert.rejects(
    runProductionHealthChecks({
      baseUrl: "https://dentalflow.example",
      fetchImpl: async () => {
        calls += 1;
        return response(503, { status: "degraded" });
      },
      log: () => {},
    }),
    /\/api\/health\/live failed its health contract \(HTTP 503\)\.; \/api\/health failed its health contract \(HTTP 503\)/,
  );
  assert.equal(calls, 2);
});

test("rejects partial successes and non-JSON responses without reading or logging their bodies", async () => {
  for (const [status, type] of [
    [202, "application/json"],
    [206, "application/json"],
    [200, null],
    [200, "text/plain; private=synthetic"],
    [200, "application/jsonp"],
  ]) {
    const logs = [];
    let reads = 0;
    await assert.rejects(
      runProductionHealthChecks({
        baseUrl: "https://dentalflow.example",
        fetchImpl: async (url) => {
          if (url.pathname === "/api/health/live") {
            return response(
              200,
              { status: "ok" },
              {
                "cache-control": "no-store",
                "content-type": "Application/JSON; charset=utf-8",
              },
            );
          }
          const result = response(status, {});
          if (type === null) result.headers.delete("content-type");
          else result.headers.set("content-type", type);
          result.json = async () => {
            reads++;
            return { status: "ok", checks: { database: "ok" } };
          };
          return result;
        },
        log: (message) => logs.push(message),
      }),
      { message: `/api/health failed its health contract (HTTP ${status}).` },
    );
    assert.equal(reads, 0);
    assert.equal(logs.length, 1);
    assert.match(logs[0], /^PASS \/api\/health\/live /);
  }
});

test("rejects malformed or incomplete readiness responses", async () => {
  let calls = 0;

  await assert.rejects(
    runProductionHealthChecks({
      baseUrl: "https://dentalflow.example",
      fetchImpl: async () => {
        calls += 1;
        return response(
          200,
          calls === 1
            ? { status: "ok" }
            : { status: "ok", checks: { database: "unavailable" } },
        );
      },
      log: () => {},
    }),
    /\/api\/health failed its health contract \(HTTP 200\)/,
  );
  assert.equal(calls, 2);
});

test("does not follow redirects", async () => {
  let redirectMode;

  await assert.rejects(
    runProductionHealthChecks({
      baseUrl: "https://dentalflow.example",
      fetchImpl: async (_url, options) => {
        redirectMode = options.redirect;
        throw new TypeError("redirect rejected");
      },
      log: () => {},
    }),
    /\/api\/health\/live \(request failed\)/,
  );
  assert.equal(redirectMode, "error");
});

test("aborts a health request that exceeds its timeout", async () => {
  await assert.rejects(
    runProductionHealthChecks({
      baseUrl: "https://dentalflow.example",
      timeoutMs: 5,
      fetchImpl: (_url, { signal }) =>
        new Promise((_, reject) => {
          signal.addEventListener(
            "abort",
            () => reject(new Error("request aborted")),
            { once: true },
          );
        }),
      log: () => {},
    }),
    /\/api\/health\/live \(timeout\)/,
  );
});

test("does not expose arbitrary transport errors or invalid base URLs", async () => {
  for (const baseUrl of ["https://dentalflow.example", "invalid-secret-url"]) {
    await assert.rejects(
      runProductionHealthChecks({
        baseUrl,
        fetchImpl: async () => {
          throw new Error("synthetic private transport detail");
        },
        log: () => {},
      }),
      {
        message:
          "/api/health/live (request failed).; /api/health (request failed).",
      },
    );
  }
});

test("requires an explicit production base URL", async () => {
  await assert.rejects(
    runProductionHealthChecks({ baseUrl: "" }),
    /PRODUCTION_BASE_URL is required/,
  );
});

test("monitor workflow checks out the script before running it", () => {
  const workflow = readFileSync(
    new URL(
      "../.github/workflows/production-health-monitor.yml",
      import.meta.url,
    ),
    "utf8",
  );
  const checkout = workflow.search(/uses: actions\/checkout@/);
  const invoke = workflow.indexOf(
    "run: node scripts/production-health-monitor.mjs",
  );
  assert.ok(checkout >= 0 && invoke > checkout);
});

test("bounds the entire response including a stalled JSON body", async () => {
  const logs = [];
  await assert.rejects(
    runProductionHealthChecks({
      baseUrl: "https://dentalflow.example",
      timeoutMs: 5,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: new Headers({
          "cache-control": "no-store",
          "content-type": "application/json",
        }),
        json: () => new Promise(() => {}),
      }),
      log: (message) => logs.push(message),
    }),
    /\/api\/health\/live \(timeout\)/,
  );
  assert.deepEqual(logs, []);
});

test("bounds a transport that ignores its abort signal", async () => {
  await assert.rejects(
    runProductionHealthChecks({
      baseUrl: "https://dentalflow.example",
      timeoutMs: 5,
      fetchImpl: () => new Promise(() => {}),
      log: () => {},
    }),
    /\/api\/health\/live \(timeout\)/,
  );
});

test("CLI production target rejects unreviewed origins without leaking input", () => {
  const origin = "https://dental-flow-brown.vercel.app";
  assert.equal(verifiedProductionOrigin(origin), origin);
  assert.equal(verifiedProductionOrigin(origin + "/"), origin);
  for (const value of [
    undefined,
    "http://dental-flow-brown.vercel.app",
    "https://staging.example.com",
    origin + ":8443",
    origin + "/login",
    origin + "?private=example",
    origin + "#fragment",
    "https://user:private@dental-flow-brown.vercel.app",
  ]) {
    assert.throws(() => verifiedProductionOrigin(value), {
      message: "Production monitor requires its reviewed HTTPS origin.",
    });
  }
});

test("a failed liveness probe still records successful readiness evidence", async () => {
  const logs = [];
  await assert.rejects(
    runProductionHealthChecks({
      baseUrl: "https://dentalflow.example",
      fetchImpl: async (url) =>
        url.pathname.endsWith("/live")
          ? response(503, { status: "degraded" })
          : response(200, { status: "ok", checks: { database: "ok" } }),
      log: (message) => logs.push(message),
    }),
    { message: "/api/health/live failed its health contract (HTTP 503)." },
  );
  assert.equal(logs.length, 1);
  assert.match(logs[0], /^PASS \/api\/health \(HTTP 200, \d+ms\)$/);
});

test("rejects cached successes and still checks database readiness", async () => {
  for (const headers of [
    {},
    { "cache-control": "public, max-age=60" },
    { "cache-control": "no-store", age: "12" },
    { "cache-control": "no-store", age: "invalid" },
  ]) {
    let calls = 0;
    const logs = [];
    await assert.rejects(
      runProductionHealthChecks({
        baseUrl: "https://dentalflow.example",
        fetchImpl: async () => {
          calls += 1;
          return calls === 1
            ? response(200, { status: "ok" }, headers)
            : response(
                200,
                { status: "ok", checks: { database: "ok" } },
                { "cache-control": "No-Store, max-age=0", age: "0" },
              );
        },
        log: (message) => logs.push(message),
      }),
      { message: "/api/health/live (unverified cache freshness)." },
    );
    assert.equal(calls, 2);
    assert.equal(logs.length, 1);
    assert.match(logs[0], /^PASS \/api\/health /);
  }
});

test("cadence requires a recent successful completed scheduled master run", () => {
  const now = Date.parse("2026-12-17T10:00:00Z");
  const run = {
    event: "schedule",
    head_branch: "master",
    status: "completed",
    conclusion: "success",
    created_at: "2026-12-17T09:40:00Z",
  };
  assert.equal(evaluateMonitorCadence([run], now), "healthy");
  assert.equal(evaluateMonitorCadence([], now), "stale");
  assert.equal(
    evaluateMonitorCadence([{ ...run, event: "push" }], now),
    "stale",
  );
  assert.equal(
    evaluateMonitorCadence([{ ...run, head_branch: "other" }], now),
    "stale",
  );
  assert.equal(
    evaluateMonitorCadence(
      [{ ...run, status: "in_progress", conclusion: null }],
      now,
    ),
    "stale",
  );
  assert.equal(
    evaluateMonitorCadence(
      [{ ...run, created_at: "2026-12-17T08:59:00Z" }],
      now,
    ),
    "stale",
  );
  assert.equal(
    evaluateMonitorCadence(
      [
        run,
        {
          ...run,
          conclusion: "failure",
          created_at: "2026-12-17T09:55:00Z",
        },
      ],
      now,
    ),
    "failed",
  );
  assert.equal(evaluateMonitorCadence(null, now), "unavailable");
});

test("cadence transport uses a fixed read-only endpoint and fails closed", async () => {
  assert.equal(await checkMonitorCadence({ token: "" }), "unavailable");
  assert.equal(
    await checkMonitorCadence({
      token: "synthetic",
      fetchImpl: async (url, options) => {
        assert.match(
          url,
          /^https:\/\/api\.github\.com\/repos\/piuushhh-07\/DentalFlow\//,
        );
        assert.equal(options.redirect, "error");
        return { ok: false };
      },
    }),
    "unavailable",
  );
});

test("cadence retries only bounded transient GitHub inventory failures", async () => {
  let calls = 0;
  const healthy = await checkMonitorCadence({
    token: "synthetic",
    now: Date.parse("2026-12-17T10:00:00Z"),
    retryDelayMs: 0,
    fetchImpl: async () => {
      calls++;
      if (calls === 1) return { ok: false, status: 503 };
      if (calls === 2) throw new Error("synthetic private transport detail");
      return Response.json({
        workflow_runs: [
          {
            event: "schedule",
            head_branch: "master",
            status: "completed",
            conclusion: "success",
            created_at: "2026-12-17T09:40:00Z",
          },
        ],
      });
    },
  });
  assert.equal(healthy, "healthy");
  assert.equal(calls, 3);

  calls = 0;
  const definitive = await checkMonitorCadence({
    token: "synthetic",
    maxAttempts: 3,
    retryDelayMs: 0,
    fetchImpl: async () => {
      calls++;
      return { ok: false, status: 404 };
    },
  });
  assert.equal(definitive, "unavailable");
  assert.equal(calls, 1);

  for (const invalid of [
    { maxAttempts: 0 },
    { maxAttempts: 6 },
    { retryDelayMs: -1 },
    { retryDelayMs: 5001 },
  ]) {
    assert.equal(
      await checkMonitorCadence({
        token: "synthetic",
        fetchImpl: async () => Response.json({ workflow_runs: [] }),
        ...invalid,
      }),
      "unavailable",
    );
  }
});

test("cadence detects a stalled newer run despite a recent successful result", () => {
  const now = Date.parse("2026-12-17T10:00:00Z");
  const success = {
    event: "schedule",
    head_branch: "master",
    status: "completed",
    conclusion: "success",
    created_at: "2026-12-17T09:30:00Z",
  };
  const pending = {
    ...success,
    status: "in_progress",
    conclusion: null,
    created_at: "2026-12-17T09:44:00Z",
  };
  const queued = {
    ...pending,
    status: "queued",
    created_at: "2026-12-17T09:59:00Z",
  };
  assert.deepEqual(describeMonitorCadence([queued, success, pending], now), {
    status: "stale",
    reason: "scheduled_run_stalled",
  });
  assert.equal(
    evaluateMonitorCadence(
      [queued, pending, { ...success, created_at: "2026-12-17T09:57:00Z" }],
      now,
    ),
    "healthy",
  );
  assert.equal(evaluateMonitorCadence([success, pending], now), "stale");
  assert.equal(
    evaluateMonitorCadence(
      [success, { ...pending, created_at: "2026-12-17T09:58:00Z" }],
      now,
    ),
    "healthy",
  );
});

test("monitor cadence reports fixed diagnostic reasons without private run data", async () => {
  const now = Date.parse("2026-12-17T10:00:00Z");
  assert.deepEqual(describeMonitorCadence([], now), {
    status: "stale",
    reason: "no_completed_scheduled_run",
  });
  const messages = [];
  const status = await checkMonitorCadence({
    token: "synthetic",
    now,
    log: (message) => messages.push(message),
    fetchImpl: async () =>
      Response.json({
        workflow_runs: [
          {
            event: "schedule",
            head_branch: "master",
            status: "completed",
            conclusion: "success",
            created_at: "2026-12-17T08:00:00Z",
            name: "private synthetic detail",
          },
        ],
      }),
  });
  assert.equal(status, "stale");
  assert.deepEqual(messages, [
    "Scheduled health-monitor reason: completed_run_too_old",
  ]);
});

test("a simultaneous failed run cannot be hidden by inventory order", () => {
  const now = Date.parse("2026-03-01T10:00:00Z");
  const success = {
    event: "schedule",
    head_branch: "master",
    status: "completed",
    conclusion: "success",
    created_at: "2026-03-01T09:30:00Z",
  };
  const failed = { ...success, conclusion: "failure" };
  for (const runs of [
    [success, failed],
    [failed, success],
  ]) {
    assert.equal(evaluateMonitorCadence(runs, now), "failed");
  }
  assert.equal(evaluateMonitorCadence([success, success], now), "healthy");
  const later = { ...success, created_at: "2026-03-01T09:31:00Z" };
  assert.equal(
    evaluateMonitorCadence([success, failed, later], now),
    "healthy",
  );
});

test("invalid scheduled timestamps cannot be normalized to recent successes", () => {
  const now = Date.parse("2026-03-01T10:00:00Z");
  for (const created_at of [
    "2026-02-29T09:30:00Z",
    "2026-03-01T09:30:00",
    ["2026-03-01T09:30:00Z"],
  ]) {
    const run = {
      event: "schedule",
      head_branch: "master",
      status: "completed",
      conclusion: "success",
      created_at,
    };
    assert.deepEqual(describeMonitorCadence([run], now), {
      status: "unavailable",
      reason: "invalid_timestamp",
    });
  }
});

test("malformed cadence inventory cannot hide behind a successful run", () => {
  const now = Date.parse("2026-12-17T10:00:00Z");
  const success = {
    event: "schedule",
    head_branch: "master",
    status: "completed",
    conclusion: "success",
    created_at: "2026-12-17T09:40:00Z",
  };
  for (const malformed of [null, {}, { event: "schedule" }]) {
    assert.deepEqual(describeMonitorCadence([success, malformed], now), {
      status: "unavailable",
      reason: "invalid_inventory",
    });
  }
});

test("malformed scheduled status cannot be masked by an earlier success", () => {
  const now = Date.parse("2026-12-17T10:00:00Z");
  const success = {
    event: "schedule",
    head_branch: "master",
    status: "completed",
    conclusion: "success",
    created_at: "2026-12-17T09:40:00Z",
  };
  for (const change of [
    { status: "unknown", conclusion: null },
    { status: "queued", conclusion: "success" },
    { status: "completed", conclusion: null },
  ]) {
    assert.deepEqual(
      describeMonitorCadence(
        [
          success,
          { ...success, ...change, created_at: "2026-12-17T09:59:00Z" },
        ],
        now,
      ),
      { status: "unavailable", reason: "invalid_run_status" },
    );
  }
});

test("independent heartbeat detects missed, corrupt and future success records", async () => {
  const { classifyHeartbeat } =
    await import("./independent-health-heartbeat.mjs");
  const now = Date.parse("2026-12-20T10:00:00Z");
  const marker = { version: 1, completedAt: now - 10 * 60_000 };
  assert.equal(classifyHeartbeat(marker, now), "healthy");
  assert.equal(
    classifyHeartbeat({ ...marker, completedAt: marker.completedAt - 1 }, now),
    "stale",
  );
  for (const invalid of [
    null,
    {},
    { ...marker, version: 0 },
    { ...marker, completedAt: now + 1 },
    { ...marker, completedAt: "2026-12-20" },
    { ...marker, unknown: true },
  ]) {
    assert.equal(classifyHeartbeat(invalid, now), "invalid");
  }
});

test("independent watch fails closed and only complete successful probes refresh its private marker", async () => {
  const { mkdtemp, readFile, rm, writeFile, symlink } =
    await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { inspectHealthHeartbeat, recordHealthHeartbeat } =
    await import("./independent-health-heartbeat.mjs");
  const dir = await mkdtemp(join(tmpdir(), "dentalflow-heartbeat-"));
  const path = join(dir, "success.json");
  const now = Date.parse("2026-12-20T10:00:00Z");
  try {
    assert.equal(await inspectHealthHeartbeat({ path, now }), "missing");
    await recordHealthHeartbeat({
      path,
      probe: async () => {},
      clock: () => now,
    });
    const before = await readFile(path, "utf8");
    assert.equal(await inspectHealthHeartbeat({ path, now }), "healthy");

    await assert.rejects(
      recordHealthHeartbeat({
        path,
        probe: async () => {
          throw new Error("synthetic readiness failure");
        },
        clock: () => now + 60_000,
      }),
    );
    assert.equal(await readFile(path, "utf8"), before);
    assert.equal(
      await inspectHealthHeartbeat({ path, now: now + 11 * 60_000 }),
      "stale",
    );
    await writeFile(path, "partial-json");
    assert.equal(await inspectHealthHeartbeat({ path, now }), "invalid");
    await writeFile(path, "x".repeat(129));
    assert.equal(await inspectHealthHeartbeat({ path, now }), "invalid");

    const link = join(dir, "symlink.json");
    await symlink(path, link);
    assert.equal(await inspectHealthHeartbeat({ path: link, now }), "invalid");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
