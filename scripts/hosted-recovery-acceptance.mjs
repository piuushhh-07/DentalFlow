import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const hour = 60 * 60 * 1000;
const day = 24 * hour;

const requiredChecks = [
  "destinationApproved",
  "independentKeyCustody",
  "isolatedRestore",
  "databaseAndObjectDigestsMatch",
  "tenantDenials",
  "authorizedFileAccess",
  "signIn",
  "billingAccess",
  "databaseHistoryReviewed",
  "objectHistoryReviewed",
  "ownerAcknowledged",
  "alternateAcknowledged",
];

function utc(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value)
  ) {
    return NaN;
  }
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return NaN;
  const normalized = value.includes(".") ? value : value.replace(/Z$/, ".000Z");
  return new Date(time).toISOString() === normalized ? time : NaN;
}

function reviewed(check) {
  return (
    check?.verified === true &&
    typeof check.evidence === "string" &&
    check.evidence.trim().length > 0 &&
    check.evidence.length <= 512
  );
}

// The two inventories contain only reviewer-verified usable restore points,
// never backup paths or payloads. A wide pair of endpoints is insufficient:
// every interval in the common database/file history must meet the RPO.
function pairedHistoryCoversWindow(database, objects, loss, restoredPoint) {
  if (!Number.isFinite(loss) || !Number.isFinite(restoredPoint)) return false;
  const parseHistory = (source) => {
    const values = source?.usablePointsAt;
    if (!Array.isArray(values) || values.length === 0 || values.length > 1000) {
      return null;
    }
    const times = values.map(utc);
    if (
      times.some((time) => !Number.isFinite(time) || time > loss) ||
      new Set(times).size !== times.length
    ) {
      return null;
    }
    times.sort((a, b) => a - b);
    if (
      times[0] !== utc(source.oldestUsableAt) ||
      times.at(-1) !== utc(source.newestUsableAt)
    ) {
      return null;
    }
    return times;
  };

  const databaseTimes = parseHistory(database);
  const objectTimes = parseHistory(objects);
  if (!databaseTimes || !objectTimes) return false;
  const objectSet = new Set(objectTimes);
  const shared = databaseTimes.filter((time) => objectSet.has(time));
  if (
    !shared.length ||
    !shared.includes(restoredPoint) ||
    shared[0] > loss - 30 * day ||
    loss - shared.at(-1) > hour
  ) {
    return false;
  }
  // Ignore gaps older than the coverage window. Include the last point at or
  // before its start, so the first hour of the window cannot be skipped.
  const start = loss - 30 * day;
  const first = shared.findLastIndex((time) => time <= start);
  return shared
    .slice(first + 1)
    .every((time, index) => time - shared[first + index] <= hour);
}

export function evaluateHostedRecoveryAcceptance(record, now = Date.now()) {
  const findings = [];
  const loss = utc(record?.lossAt);
  const outage = utc(record?.outageStartedAt);
  const verified = utc(record?.serviceVerifiedAt);
  const databasePoint = utc(record?.database?.restorePointAt);
  const objectPoint = utc(record?.objects?.restorePointAt);
  const pointsValid =
    Number.isFinite(loss) &&
    Number.isFinite(databasePoint) &&
    Number.isFinite(objectPoint) &&
    databasePoint === objectPoint &&
    databasePoint <= loss;
  const lossMs = pointsValid ? loss - databasePoint : null;
  if (lossMs === null || lossMs > hour) findings.push("recovery_point");

  const timingValid =
    Number.isFinite(now) &&
    Number.isFinite(outage) &&
    Number.isFinite(loss) &&
    Number.isFinite(verified) &&
    outage <= loss &&
    loss <= verified &&
    verified <= now;
  const outageMs = timingValid ? verified - outage : null;
  if (outageMs === null || outageMs > 8 * hour) {
    findings.push("service_recovery");
  }

  for (const [name, source] of [
    ["database_retention", record?.database],
    ["object_retention", record?.objects],
  ]) {
    const oldest = utc(source?.oldestUsableAt);
    const newest = utc(source?.newestUsableAt);
    const point = utc(source?.restorePointAt);
    if (
      !pointsValid ||
      !Number.isFinite(oldest) ||
      !Number.isFinite(newest) ||
      oldest > loss - 30 * day ||
      oldest > point ||
      newest < point ||
      newest > loss
    ) {
      findings.push(name);
    }
  }

  if (
    !pointsValid ||
    !pairedHistoryCoversWindow(
      record?.database,
      record?.objects,
      loss,
      databasePoint,
    )
  ) {
    findings.push("paired_retention_coverage");
  }

  for (const check of requiredChecks) {
    if (!reviewed(record?.checks?.[check])) findings.push(check);
  }
  return {
    status: findings.length ? "no-go" : "review-ready",
    findings,
    lossMs,
    outageMs,
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  // Read the private review record locally. Never print evidence references,
  // source records, timestamps, paths or parse errors.
  const chunks = [];
  let bytes = 0;
  try {
    for await (const chunk of process.stdin) {
      // Allow two formatted 1,000-point inventories and evidence references.
      bytes += chunk.length;
      if (bytes > 128 * 1024) {
        throw new Error("Invalid recovery record");
      }
      chunks.push(chunk);
    }
    const input = new TextDecoder("utf-8", { fatal: true }).decode(
      Buffer.concat(chunks),
    );
    const report = evaluateHostedRecoveryAcceptance(JSON.parse(input));
    console.log(JSON.stringify(report));
    if (report.status !== "review-ready") process.exitCode = 1;
  } catch {
    console.error("Invalid or unavailable hosted recovery record.");
    process.exitCode = 1;
  }
}
