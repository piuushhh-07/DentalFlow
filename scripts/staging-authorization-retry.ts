import assert from "node:assert/strict";
import { createHash } from "node:crypto";

export function authorizationRetryFingerprint(evidence: {
  eventId: string;
  providerId: string;
  subscriptionId: string;
  planId: string;
  receivedAt: Date;
  processedAt: Date;
  eventCreatedAt: Date;
  attemptCount: number;
  trialStartedAt: Date;
  trialEndsAt: Date;
}) {
  // Fixed order and version, with no raw identifiers or payloads in output.
  const fields = [
    "dentalflow-authorization-retry-v1",
    evidence.eventId,
    evidence.providerId,
    evidence.subscriptionId,
    evidence.planId,
    evidence.receivedAt.toISOString(),
    evidence.processedAt.toISOString(),
    evidence.eventCreatedAt.toISOString(),
    evidence.attemptCount,
    evidence.trialStartedAt.toISOString(),
    evidence.trialEndsAt.toISOString(),
  ];
  return createHash("sha256").update(JSON.stringify(fields)).digest("hex");
}

export function verifyAuthorizationRetryBaseline(
  fingerprint: string,
  baseline: string,
) {
  assert.match(fingerprint, /^[0-9a-f]{64}$/);
  if (!baseline) return "baseline";
  assert.match(baseline, /^[0-9a-f]{64}$/, "Invalid retry baseline");
  assert.equal(
    fingerprint,
    baseline,
    "The authorization event or trial changed after the reviewed retry",
  );
  return "matched";
}
