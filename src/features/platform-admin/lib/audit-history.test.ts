import assert from "node:assert/strict";
import test from "node:test";

import { Prisma, type PrismaClient } from "@prisma/client";

import {
  auditHistoryFilter,
  auditOperatorIds,
  readAuditHistory,
} from "./audit-history";

test("audit history is disabled unless explicitly enabled", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const env = {
    DENTALFLOW_PLATFORM_ADMIN_ENABLED: "true",
    DENTALFLOW_PLATFORM_AUDIT_USER_IDS: id,
  };
  assert.deepEqual(auditOperatorIds(env), []);
  const enabled = { ...env, DENTALFLOW_PLATFORM_AUDIT_ENABLED: "true" };
  assert.deepEqual(auditOperatorIds(enabled), [id]);
  assert.deepEqual(
    auditOperatorIds({ ...enabled, DENTALFLOW_PLATFORM_AUDIT_USER_IDS: "x" }),
    [],
  );
});

test("audit history filters accept only fixed outcomes", () => {
  assert.equal(auditHistoryFilter("DENIED"), "DENIED");
  assert.equal(auditHistoryFilter("AUTHORIZED"), "AUTHORIZED");
  assert.equal(auditHistoryFilter("MUTATIONS"), "MUTATIONS");
  assert.equal(auditHistoryFilter(["DENIED"]), "ALL");
  assert.equal(auditHistoryFilter(undefined), "ALL");
});

test("commercial audit tables are queried only behind their explicit gate", async () => {
  let queryText = "";
  const db = {
    $queryRaw: async (query: Prisma.Sql) => {
      queryText = query.sql;
      return [];
    },
  } as unknown as Pick<PrismaClient, "$queryRaw">;
  const asOf = new Date("2026-02-01T00:00:00.000Z");

  await readAuditHistory(db, "ALL", false, asOf);
  assert.match(queryText, /clinic_access_transitions/);
  assert.match(queryText, /support_ticket_transitions/);
  assert.doesNotMatch(queryText, /platform_feature_flag_transitions/);
  assert.doesNotMatch(queryText, /platform_campaign_revisions/);
  assert.doesNotMatch(queryText, /support_ticket_replies|platform_coupon/);

  await readAuditHistory(db, "MUTATIONS", true, asOf);
  assert.match(queryText, /platform_feature_flag_transitions/);
  assert.match(queryText, /platform_campaign_revisions/);
  assert.doesNotMatch(queryText, /support_ticket_replies|platform_coupon/);

  await readAuditHistory(db, "MUTATIONS", false, asOf, true);
  assert.match(queryText, /support_ticket_replies/);
  assert.match(queryText, /platform_coupon_drafts/);
  assert.match(queryText, /platform_coupons/);
  assert.match(queryText, /reply\."senderRole" = 'OPERATOR'/);
  assert.doesNotMatch(
    queryText,
    /platform_feature_flag_transitions|platform_campaign_revisions/,
  );
  assert.doesNotMatch(
    queryText,
    /reply\.body|coupon\.code|draft\.code|providerOfferId|platform_coupon_redemptions/,
  );
});
