import assert from "node:assert/strict";
import test from "node:test";

import { platformCampaignOperatorIds } from "./platform-campaign-authorization";
import {
  cancelPlatformCampaign,
  createPlatformCampaign,
  parsePlatformCampaignCancellationInput,
} from "./platform-campaign-management";

const actorId = "10000000-0000-4000-8000-000000000001";
const campaignId = "30000000-0000-4000-8000-000000000003";
const input = {
  kind: "ANNOUNCEMENT" as const,
  title: "Holiday hours",
  body: "The clinic will be closed on the public holiday.",
  startsAt: new Date("2026-01-01T18:30:00.000Z"),
  endsAt: new Date("2026-01-10T18:29:59.999Z"),
};

function transactionHarness(
  options: {
    grants?: Array<{ userId: string }>;
    latest?: Array<{
      campaignId: string;
      version: number;
      kind: string;
      title: string;
      body: string;
      startsAt: Date;
      endsAt: Date;
      state: string;
    }>;
  } = {},
) {
  const calls: unknown[] = [];
  const tx = {
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      calls.push({ strings: [...strings], values });
      if (strings.join("").includes("platform_operator_grants")) {
        return options.grants ?? [{ userId: actorId }];
      }
      if (strings.join("").includes("pg_advisory_xact_lock")) return [];
      return (
        options.latest ?? [
          {
            campaignId,
            version: 1,
            ...input,
            state: "PUBLISHED",
          },
        ]
      );
    },
    platformCampaignRevision: {
      create: async (args: unknown) => {
        calls.push(args);
        return { id: "revision-id" };
      },
    },
  } as unknown as Parameters<typeof createPlatformCampaign>[0];
  return { tx, calls };
}

test("campaign operators are gated by platform-admin and separate operator allowlists", () => {
  const environment = {
    DENTALFLOW_PLATFORM_ADMIN_ENABLED: "true",
    DENTALFLOW_PLATFORM_ADMIN_USER_IDS: actorId,
    DENTALFLOW_PLATFORM_CAMPAIGNS_ENABLED: "true",
    DENTALFLOW_PLATFORM_CAMPAIGNS_USER_IDS: actorId,
  };
  assert.deepEqual(platformCampaignOperatorIds(environment), [actorId]);
  assert.deepEqual(
    platformCampaignOperatorIds({
      ...environment,
      DENTALFLOW_PLATFORM_CAMPAIGNS_USER_IDS:
        "30000000-0000-4000-8000-000000000003",
    }),
    [],
  );
  assert.deepEqual(
    platformCampaignOperatorIds({
      ...environment,
      DENTALFLOW_PLATFORM_CAMPAIGNS_ENABLED: "false",
    }),
    [],
  );
});

test("campaign creation locks a viewer grant and appends the first revision", async () => {
  const { tx, calls } = transactionHarness();
  assert.equal(
    await createPlatformCampaign(tx, actorId, campaignId, input),
    "created",
  );
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], {
    data: {
      campaignId,
      actorUserId: actorId,
      version: 1,
      ...input,
      state: "PUBLISHED",
      reason: "CREATED",
    },
    select: { id: true },
  });
});

test("campaign cancellation appends a revision and rejects stale versions", async () => {
  const parsed = parsePlatformCampaignCancellationInput({
    campaignId,
    expectedVersion: 1,
    confirmed: true,
  });
  assert.equal(parsed.success, true);
  if (!parsed.success) return;

  const harness = transactionHarness();
  assert.equal(
    await cancelPlatformCampaign(harness.tx, actorId, parsed.data),
    "cancelled",
  );
  assert.deepEqual(harness.calls[3], {
    data: {
      campaignId,
      actorUserId: actorId,
      version: 2,
      kind: "ANNOUNCEMENT",
      title: "Holiday hours",
      body: "The clinic will be closed on the public holiday.",
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      state: "CANCELLED",
      reason: "CANCELLED",
    },
    select: { id: true },
  });

  assert.equal(
    parsePlatformCampaignCancellationInput({
      campaignId,
      expectedVersion: 1,
      confirmed: false,
    }).success,
    false,
  );
  const stale = transactionHarness({
    latest: [
      {
        campaignId,
        version: 2,
        ...input,
        state: "CANCELLED",
      },
    ],
  });
  assert.equal(
    await cancelPlatformCampaign(stale.tx, actorId, parsed.data),
    "stale",
  );
});

test("campaign changes stop before writes when the operator grant is absent", async () => {
  const creation = transactionHarness({ grants: [] });
  assert.equal(
    await createPlatformCampaign(creation.tx, actorId, campaignId, input),
    "denied",
  );
  assert.equal(creation.calls.length, 1);

  const parsed = parsePlatformCampaignCancellationInput({
    campaignId,
    expectedVersion: 1,
    confirmed: true,
  });
  assert.ok(parsed.success);
  const cancellation = transactionHarness({ grants: [] });
  assert.equal(
    await cancelPlatformCampaign(cancellation.tx, actorId, parsed.data),
    "denied",
  );
  assert.equal(cancellation.calls.length, 1);
});
