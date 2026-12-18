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
  let input = "";
  try {
    for await (const chunk of process.stdin) {
      input += chunk.toString();
      if (Buffer.byteLength(input) > 64 * 1024) {
        throw new Error("Invalid recovery record");
      }
    }
    const report = evaluateHostedRecoveryAcceptance(JSON.parse(input));
    console.log(JSON.stringify(report));
    if (report.status !== "review-ready") process.exitCode = 1;
  } catch {
    console.error("Invalid or unavailable hosted recovery record.");
    process.exitCode = 1;
  }
}
