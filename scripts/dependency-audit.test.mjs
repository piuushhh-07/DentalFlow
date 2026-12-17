import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  evaluateAuditPolicy,
  formatAuditSummary,
  parseNpmAuditOutput,
  runDependencyAudit,
  runNpmAudit,
} from "./dependency-audit.mjs";

function makeReport(counts = {}, vulnerabilities = {}) {
  const normalizedCounts = {
    critical: 0,
    high: 0,
    moderate: 0,
    low: 0,
    info: 0,
    ...counts,
  };
  return {
    metadata: {
      vulnerabilities: {
        ...normalizedCounts,
        total: Object.values(normalizedCounts).reduce(
          (total, count) => total + count,
          0,
        ),
      },
    },
    vulnerabilities,
  };
}

function vulnerability(severity, options = {}) {
  return {
    severity,
    isDirect: false,
    fixAvailable: false,
    ...options,
  };
}

test("critical findings block the audit, including development-only findings", () => {
  const all = makeReport(
    { critical: 1 },
    {
      "dev-package": vulnerability("critical"),
    },
  );
  const production = makeReport();

  assert.equal(evaluateAuditPolicy(all, production).passed, false);

  const productionCritical = makeReport(
    { critical: 1 },
    {
      "prod-package": vulnerability("critical"),
    },
  );
  assert.equal(
    evaluateAuditPolicy(productionCritical, productionCritical).passed,
    false,
  );
});

test("high findings block when present in production dependencies", () => {
  const all = makeReport(
    { high: 1 },
    {
      "prod-package": vulnerability("high"),
    },
  );
  const production = makeReport(
    { high: 1 },
    {
      "prod-package": vulnerability("high"),
    },
  );

  assert.deepEqual(evaluateAuditPolicy(all, production).blockingReasons, [
    "High vulnerabilities were found in production dependencies.",
  ]);
});

test("high development-only and moderate or low findings are reported but non-blocking", () => {
  const all = makeReport(
    { high: 1, moderate: 1, low: 1 },
    {
      "dev-package": vulnerability("high"),
      "moderate-package": vulnerability("moderate", {
        via: [{ title: "synthetic-secret-value" }],
      }),
      "low-package": vulnerability("low"),
    },
  );
  const production = makeReport(
    { moderate: 1, low: 1 },
    {
      "moderate-package": vulnerability("moderate"),
      "low-package": vulnerability("low"),
    },
  );

  assert.equal(evaluateAuditPolicy(all, production).passed, true);
  const summary = formatAuditSummary({
    allDependencies: all,
    productionDependencies: production,
  });
  assert.match(summary, /\| dev-package \| high \| development-only \|/);
  assert.match(summary, /\| moderate-package \| moderate \| production \|/);
  assert.equal(summary.includes("synthetic-secret-value"), false);
});

test("valid vulnerability reports accept npm's findings exit status", () => {
  const report = makeReport(
    { high: 1 },
    {
      "prod-package": vulnerability("high"),
    },
  );

  assert.deepEqual(parseNpmAuditOutput(JSON.stringify(report), 1), report);
});

test("invalid npm audit output fails without echoing raw output", () => {
  const secretLikeOutput = '{"token":"synthetic-secret-value"}';

  assert.throws(
    () => parseNpmAuditOutput(secretLikeOutput, 1),
    (error) => {
      assert.equal(
        error.message,
        "npm audit did not return a complete vulnerability report.",
      );
      assert.equal(error.message.includes("synthetic-secret-value"), false);
      return true;
    },
  );
});

test("audit command failures are not treated as passing reports", () => {
  let calls = 0;
  const optionsSeen = [];
  assert.throws(
    () =>
      runDependencyAudit({
        audit: (options) => {
          optionsSeen.push(options);
          calls += 1;
          throw new Error("synthetic-secret-value");
        },
        writeSummary: () => {},
      }),
    /Dependency audit could not complete/,
  );
  assert.equal(calls, 2);
  assert.deepEqual(optionsSeen, [{}, { omitDev: true }]);
});

test("production audit explicitly uses npm's dev-dependency omission flag", () => {
  const previousNpmExecPath = process.env.npm_execpath;
  process.env.npm_execpath = "synthetic-npm-cli.js";
  const calls = [];

  try {
    runNpmAudit({
      omitDev: true,
      execute: (command, args) => {
        calls.push({ command, args });
        return { status: 0, stdout: JSON.stringify(makeReport()) };
      },
    });
  } finally {
    if (previousNpmExecPath === undefined) {
      delete process.env.npm_execpath;
    } else {
      process.env.npm_execpath = previousNpmExecPath;
    }
  }

  assert.deepEqual(calls, [
    {
      command: process.execPath,
      args: ["synthetic-npm-cli.js", "audit", "--json", "--omit=dev"],
    },
  ]);
});

test("workflow invokes the policy evaluator and does not upload raw reports", () => {
  const workflow = readFileSync(
    new URL("../.github/workflows/dependency-audit.yml", import.meta.url),
    "utf8",
  );

  assert.match(workflow, /npm run audit:dependencies/);
  assert.match(workflow, /pull_request:/);
  assert.doesNotMatch(workflow, /\|\| true/);
  assert.doesNotMatch(
    workflow,
    /upload-artifact|npm-audit-(all|production)\.json/,
  );
});

test("audit timeout fails closed without exposing transport details", () => {
  const previous = process.env.npm_execpath;
  process.env.npm_execpath = "synthetic-npm-cli.js";
  try {
    assert.throws(
      () =>
        runNpmAudit({
          execute: (_command, _args, options) => {
            assert.equal(options.timeout, 120_000);
            assert.equal(options.killSignal, "SIGKILL");
            return { error: new Error("private timeout detail") };
          },
        }),
      { message: "npm audit could not be started." },
    );
  } finally {
    if (previous === undefined) delete process.env.npm_execpath;
    else process.env.npm_execpath = previous;
  }
});
