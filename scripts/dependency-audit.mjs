import { appendFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const severities = ["critical", "high", "moderate", "low", "info"];
const countSeverities = ["critical", "high", "moderate", "low"];

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseNpmAuditOutput(stdout, exitCode) {
  let report;
  try {
    report = JSON.parse(stdout);
  } catch {
    throw new Error("npm audit did not return valid JSON.");
  }

  const counts = report?.metadata?.vulnerabilities;
  if (
    !isRecord(report) ||
    report.error ||
    !isRecord(counts) ||
    !isRecord(report.vulnerabilities) ||
    !Number.isInteger(counts.total) ||
    counts.total < 0 ||
    severities.some(
      (severity) => !Number.isInteger(counts[severity]) || counts[severity] < 0,
    )
  ) {
    throw new Error(
      "npm audit did not return a complete vulnerability report.",
    );
  }

  if (exitCode !== 0 && !(exitCode === 1 && counts.total > 0)) {
    throw new Error("npm audit exited unexpectedly.");
  }

  for (const [name, vulnerability] of Object.entries(report.vulnerabilities)) {
    if (
      typeof name !== "string" ||
      !isRecord(vulnerability) ||
      !severities.includes(vulnerability.severity) ||
      typeof vulnerability.isDirect !== "boolean"
    ) {
      throw new Error("npm audit returned an invalid vulnerability entry.");
    }
  }

  const actualCounts = Object.fromEntries(
    severities.map((severity) => [severity, 0]),
  );
  for (const vulnerability of Object.values(report.vulnerabilities)) {
    actualCounts[vulnerability.severity] += 1;
  }
  if (
    countSeverities.some(
      (severity) => actualCounts[severity] !== counts[severity],
    ) ||
    actualCounts.info !== counts.info ||
    Object.values(actualCounts).reduce((total, count) => total + count, 0) !==
      counts.total
  ) {
    throw new Error("npm audit returned inconsistent vulnerability metadata.");
  }

  return report;
}

export function runNpmAudit({ omitDev = false, execute = spawnSync } = {}) {
  if (!process.env.npm_execpath) {
    throw new Error("npm CLI path is unavailable.");
  }
  const args = [process.env.npm_execpath, "audit", "--json"];
  if (omitDev) args.push("--omit=dev");

  const result = execute(process.execPath, args, {
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
    windowsHide: true,
    timeout: 120_000,
    killSignal: "SIGKILL",
  });

  if (result.error) {
    throw new Error("npm audit could not be started.");
  }

  return parseNpmAuditOutput(result.stdout ?? "", result.status);
}

export function evaluateAuditPolicy(allDependencies, productionDependencies) {
  const allCounts = allDependencies.metadata.vulnerabilities;
  const productionCounts = productionDependencies.metadata.vulnerabilities;
  const blockingReasons = [];

  if (
    allCounts.critical > 0 ||
    productionCounts.critical > 0 ||
    Object.values(allDependencies.vulnerabilities).some(
      (vulnerability) => vulnerability.severity === "critical",
    ) ||
    Object.values(productionDependencies.vulnerabilities).some(
      (vulnerability) => vulnerability.severity === "critical",
    )
  ) {
    blockingReasons.push("Critical vulnerabilities were found.");
  }
  if (
    productionCounts.high > 0 ||
    Object.values(productionDependencies.vulnerabilities).some(
      (vulnerability) => vulnerability.severity === "high",
    )
  ) {
    blockingReasons.push(
      "High vulnerabilities were found in production dependencies.",
    );
  }

  return {
    passed: blockingReasons.length === 0,
    blockingReasons,
  };
}

function escapeMarkdown(value) {
  return String(value).replace(/[|`\r\n]/g, " ");
}

function formatCounts(counts) {
  return [
    `- Total: **${counts.total}**`,
    `- Critical: ${counts.critical}`,
    `- High: ${counts.high}`,
    `- Moderate: ${counts.moderate}`,
    `- Low: ${counts.low}`,
  ];
}

export function formatAuditSummary({
  allDependencies,
  productionDependencies,
  errors = [],
}) {
  const lines = ["# DentalFlow dependency audit", ""];
  const reports = [
    ["All dependencies", allDependencies],
    ["Production dependencies", productionDependencies],
  ];

  for (const [label, report] of reports) {
    lines.push(`## ${label}`);
    if (!report) {
      lines.push(
        "Audit report unavailable; raw command output was not logged.",
        "",
      );
      continue;
    }

    lines.push(...formatCounts(report.metadata.vulnerabilities), "");
  }

  if (allDependencies && productionDependencies) {
    const productionNames = new Set(
      Object.keys(productionDependencies.vulnerabilities),
    );
    const entries = Object.entries(allDependencies.vulnerabilities);

    lines.push(
      "| Package | Severity | Scope | Direct | Fix available |",
      "|---|---|---|---:|---:|",
    );
    for (const [name, vulnerability] of entries) {
      lines.push(
        `| ${escapeMarkdown(name)} | ${vulnerability.severity} | ${
          productionNames.has(name) ? "production" : "development-only"
        } | ${vulnerability.isDirect ? "yes" : "no"} | ${
          vulnerability.fixAvailable ? "yes" : "no"
        } |`,
      );
    }
    if (entries.length === 0) lines.push("| None | — | — | — | — |");
    lines.push("");
  }

  if (errors.length > 0) {
    lines.push(
      "## Policy result",
      `Failed because an audit report could not be validated (${errors.join(", ")}).`,
      "",
    );
    return lines.join("\n");
  }

  const result = evaluateAuditPolicy(allDependencies, productionDependencies);
  lines.push("## Policy result");
  if (result.passed) {
    lines.push(
      "Passed: no critical findings; no high-severity production findings.",
      "",
    );
  } else {
    lines.push(...result.blockingReasons.map((reason) => `- ${reason}`), "");
  }
  return lines.join("\n");
}

export function runDependencyAudit({
  audit = runNpmAudit,
  writeSummary: write = writeSummary,
} = {}) {
  const results = {
    allDependencies: undefined,
    productionDependencies: undefined,
  };
  const errors = [];

  for (const [key, options, label] of [
    ["allDependencies", {}, "all-dependencies"],
    ["productionDependencies", { omitDev: true }, "production-dependencies"],
  ]) {
    try {
      results[key] = audit(options);
    } catch {
      errors.push(label);
    }
  }

  const summary = formatAuditSummary({ ...results, errors });
  write(summary);

  if (errors.length > 0) {
    throw new Error(
      "Dependency audit could not complete; see the sanitized summary.",
    );
  }

  const policy = evaluateAuditPolicy(
    results.allDependencies,
    results.productionDependencies,
  );
  if (!policy.passed) {
    throw new Error("Dependency audit failed the configured severity policy.");
  }
}

function writeSummary(summary) {
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  } else {
    process.stdout.write(`${summary}\n`);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    runDependencyAudit();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
