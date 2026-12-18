import assert from "node:assert/strict";
import test from "node:test";

import {
  parsePlatformCampaignInput,
  readActivePlatformCampaigns,
} from "./platform-campaigns";

const now = new Date("2026-01-01T12:00:00.000Z");
const input = {
  kind: "ANNOUNCEMENT",
  title: "Holiday hours",
  body: "The clinic will be closed on the public holiday.",
  startsOn: "2026-01-02",
  endsOn: "2026-01-10",
};

test("campaigns accept plain informational copy with a valid India-time window", () => {
  const parsed = parsePlatformCampaignInput(input, now);
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(
      parsed.data.startsAt.toISOString(),
      "2026-01-01T18:30:00.000Z",
    );
    assert.equal(parsed.data.endsAt.toISOString(), "2026-01-10T18:29:59.999Z");
  }
});

test("campaign windows reject invalid dates, old schedules, and durations over 90 days", () => {
  for (const invalid of [
    { ...input, startsOn: "2026-02-31" },
    { ...input, startsOn: "9999-12-31" },
    { ...input, startsOn: "2025-12-30" },
    { ...input, endsOn: "2026-04-15" },
    { ...input, title: " " },
    { ...input, unexpected: "price" },
  ]) {
    assert.equal(parsePlatformCampaignInput(invalid, now).success, false);
  }
});

test("invalid campaign clocks fail before publishing or reading", async () => {
  for (const clock of [new Date(NaN), new Date(8640000000000000)]) {
    assert.equal(parsePlatformCampaignInput(input, clock).success, false);
  }
  const db = {
    $queryRaw: async () => assert.fail("Unexpected database read"),
  } as unknown as Parameters<typeof readActivePlatformCampaigns>[0];
  await assert.rejects(readActivePlatformCampaigns(db, new Date(NaN)));
});
