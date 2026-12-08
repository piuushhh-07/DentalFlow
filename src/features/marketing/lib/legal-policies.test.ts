import assert from "node:assert/strict";
import test from "node:test";

import { findLegalPolicy, legalPolicies } from "./legal-policies";

test("policy catalogue includes all five distinct review topics", () => {
  assert.deepEqual(
    legalPolicies.map((policy) => policy.slug),
    ["privacy", "terms", "subscription", "refunds", "data-retention"],
  );
  for (const policy of legalPolicies) {
    assert.equal(findLegalPolicy(policy.slug), policy);
    assert.ok(policy.sections.length >= 2);
  }
});

test("unknown and nested policy slugs do not resolve", () => {
  assert.equal(findLegalPolicy("unknown"), undefined);
  assert.equal(findLegalPolicy("privacy/private"), undefined);
});
