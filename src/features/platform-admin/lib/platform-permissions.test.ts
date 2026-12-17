import assert from "node:assert/strict";
import test from "node:test";

import { permitsPlatformOperation } from "./platform-permissions";

const grant = {
  userId: "operator-a",
  role: "VIEWER",
  revokedAt: null,
};

test("platform permission requires a matching unrevoked viewer grant", () => {
  assert.equal(
    permitsPlatformOperation("operator-a", grant, "VIEW_OVERVIEW"),
    true,
  );
  assert.equal(
    permitsPlatformOperation("operator-b", grant, "VIEW_OVERVIEW"),
    false,
  );
  assert.equal(
    permitsPlatformOperation("operator-a", null, "VIEW_OVERVIEW"),
    false,
  );
  assert.equal(
    permitsPlatformOperation(
      "operator-a",
      { ...grant, revokedAt: new Date() },
      "VIEW_OVERVIEW",
    ),
    false,
  );
  for (const role of ["OWNER", "STAFF", "PLATFORM_ADMIN", "UNKNOWN"]) {
    assert.equal(
      permitsPlatformOperation(
        "operator-a",
        { ...grant, role },
        "VIEW_OVERVIEW",
      ),
      false,
    );
  }
});

test("clinic directory requires a matching unrevoked viewer grant", () => {
  assert.equal(
    permitsPlatformOperation("operator-a", grant, "VIEW_CLINIC_DIRECTORY"),
    true,
  );
  assert.equal(
    permitsPlatformOperation("operator-a", null, "VIEW_CLINIC_DIRECTORY"),
    false,
  );
  assert.equal(
    permitsPlatformOperation("operator-a", grant, "EXPORT_CLINIC_DIRECTORY"),
    true,
  );
  assert.equal(
    permitsPlatformOperation(
      "operator-a",
      { ...grant, revokedAt: new Date() },
      "VIEW_CLINIC_DIRECTORY",
    ),
    false,
  );
});

test("recorded receipts require a matching unrevoked operator grant", () => {
  assert.equal(
    permitsPlatformOperation("operator-a", grant, "VIEW_RECORDED_RECEIPTS"),
    true,
  );
  assert.equal(
    permitsPlatformOperation("operator-b", grant, "VIEW_RECORDED_RECEIPTS"),
    false,
  );
  assert.equal(
    permitsPlatformOperation(
      "operator-a",
      { ...grant, revokedAt: new Date() },
      "VIEW_RECORDED_RECEIPTS",
    ),
    false,
  );
});

test("audit history needs a current operator grant", () => {
  assert.equal(
    permitsPlatformOperation("operator-a", grant, "VIEW_AUDIT_HISTORY"),
    true,
  );
  assert.equal(
    permitsPlatformOperation("operator-b", grant, "VIEW_AUDIT_HISTORY"),
    false,
  );
});

test("support agents and viewers have separate permissions", () => {
  const agent = { ...grant, role: "SUPPORT_AGENT" };
  assert.equal(
    permitsPlatformOperation("operator-a", grant, "VIEW_SUPPORT_QUEUE"),
    false,
  );
  assert.equal(
    permitsPlatformOperation("operator-a", agent, "VIEW_SUPPORT_QUEUE"),
    true,
  );
  assert.equal(
    permitsPlatformOperation("operator-a", agent, "VIEW_OVERVIEW"),
    false,
  );
  assert.equal(
    permitsPlatformOperation(
      "operator-a",
      { ...agent, revokedAt: new Date() },
      "VIEW_SUPPORT_QUEUE",
    ),
    false,
  );
});

test("only an active support agent can update tickets", () => {
  assert.equal(
    permitsPlatformOperation("operator-a", grant, "UPDATE_SUPPORT_TICKET"),
    false,
  );
  assert.equal(
    permitsPlatformOperation(
      "operator-a",
      { ...grant, role: "SUPPORT_AGENT" },
      "UPDATE_SUPPORT_TICKET",
    ),
    true,
  );
});

test("clinic access changes require a viewer grant in addition to the dedicated allowlist", () => {
  assert.equal(
    permitsPlatformOperation("operator-a", grant, "MANAGE_CLINIC_ACCESS"),
    true,
  );
  assert.equal(
    permitsPlatformOperation(
      "operator-a",
      { ...grant, role: "SUPPORT_AGENT" },
      "MANAGE_CLINIC_ACCESS",
    ),
    false,
  );
  assert.equal(
    permitsPlatformOperation("operator-b", grant, "MANAGE_CLINIC_ACCESS"),
    false,
  );
  assert.equal(
    permitsPlatformOperation(
      "operator-a",
      { ...grant, revokedAt: new Date() },
      "MANAGE_CLINIC_ACCESS",
    ),
    false,
  );
});

test("commercial controls require the viewer role and dedicated operator gates", () => {
  for (const permission of [
    "MANAGE_FEATURE_FLAGS",
    "VIEW_PLATFORM_CAMPAIGNS",
    "MANAGE_PLATFORM_CAMPAIGNS",
  ] as const) {
    assert.equal(
      permitsPlatformOperation("operator-a", grant, permission),
      true,
    );
    assert.equal(
      permitsPlatformOperation(
        "operator-a",
        { ...grant, role: "SUPPORT_AGENT" },
        permission,
      ),
      false,
    );
    assert.equal(
      permitsPlatformOperation(
        "operator-a",
        { ...grant, revokedAt: new Date() },
        permission,
      ),
      false,
    );
  }
});
