import assert from "node:assert/strict";
import test from "node:test";

import { ClinicRole } from "@prisma/client";

import {
  authorizeClinicMembership,
  authorizeClinicRole,
  ClinicAccessDeniedError,
  ClinicRoleDeniedError,
} from "@/features/auth/lib/authorization";

const userId = "10000000-0000-4000-8000-000000000001";
const clinicId = "20000000-0000-4000-8000-000000000001";
const otherClinicId = "20000000-0000-4000-8000-000000000002";

test("authorizes only the matching user and clinic membership", () => {
  const membership = authorizeClinicMembership(userId, clinicId, {
    userId,
    clinicId,
    role: ClinicRole.OWNER,
    active: true,
  });

  assert.deepEqual(membership, {
    userId,
    clinicId,
    role: ClinicRole.OWNER,
  });
});

test("denies an inactive clinic membership", () => {
  assert.throws(
    () =>
      authorizeClinicMembership(userId, clinicId, {
        userId,
        clinicId,
        role: ClinicRole.OWNER,
        active: false,
      }),
    ClinicAccessDeniedError,
  );
});

test("denies a revoked clinic membership", () => {
  assert.throws(
    () =>
      authorizeClinicMembership(userId, clinicId, {
        userId,
        clinicId,
        role: ClinicRole.OWNER,
        active: true,
        revokedAt: new Date("2026-11-09T00:00:00.000Z"),
      }),
    ClinicAccessDeniedError,
  );
});

test("denies a missing membership", () => {
  assert.throws(
    () => authorizeClinicMembership(userId, clinicId, null),
    ClinicAccessDeniedError,
  );
});

test("denies a membership for a different clinic", () => {
  assert.throws(
    () =>
      authorizeClinicMembership(userId, clinicId, {
        userId,
        clinicId: otherClinicId,
        role: ClinicRole.OWNER,
        active: true,
      }),
    ClinicAccessDeniedError,
  );
});

test("denies a membership belonging to a different authenticated user", () => {
  assert.throws(
    () =>
      authorizeClinicMembership(userId, clinicId, {
        userId: "10000000-0000-4000-8000-000000000002",
        clinicId,
        role: ClinicRole.OWNER,
        active: true,
      }),
    ClinicAccessDeniedError,
  );
});

test("uses the database membership role for role authorization", () => {
  const staffMembership = {
    userId,
    clinicId,
    role: ClinicRole.STAFF,
    active: true,
  };
  const verifiedMembership = authorizeClinicMembership(
    userId,
    clinicId,
    staffMembership,
  );

  assert.throws(
    () => authorizeClinicRole(verifiedMembership, [ClinicRole.OWNER]),
    ClinicRoleDeniedError,
  );
  assert.equal(
    authorizeClinicRole(verifiedMembership, [
      ClinicRole.OWNER,
      ClinicRole.STAFF,
    ]).role,
    ClinicRole.STAFF,
  );
});

test("appointment scheduling permits only verified OWNER and STAFF memberships", () => {
  for (const role of [ClinicRole.OWNER, ClinicRole.STAFF]) {
    const membership = authorizeClinicMembership(userId, clinicId, {
      userId,
      clinicId,
      role,
      active: true,
    });

    assert.equal(
      authorizeClinicRole(membership, [ClinicRole.OWNER, ClinicRole.STAFF])
        .role,
      role,
    );
  }

  assert.throws(
    () => authorizeClinicMembership(userId, clinicId, null),
    ClinicAccessDeniedError,
  );
});

test("allows template editing only for an owner membership", () => {
  const owner = authorizeClinicMembership(userId, clinicId, {
    userId,
    clinicId,
    role: ClinicRole.OWNER,
    active: true,
  });
  assert.equal(
    authorizeClinicRole(owner, [ClinicRole.OWNER]).role,
    ClinicRole.OWNER,
  );

  const staff = authorizeClinicMembership(userId, clinicId, {
    userId,
    clinicId,
    role: ClinicRole.STAFF,
    active: true,
  });
  assert.throws(
    () => authorizeClinicRole(staff, [ClinicRole.OWNER]),
    ClinicRoleDeniedError,
  );

  assert.throws(
    () =>
      authorizeClinicMembership(userId, otherClinicId, {
        userId,
        clinicId,
        role: ClinicRole.OWNER,
        active: true,
      }),
    ClinicAccessDeniedError,
  );
});

test("restricts destructive patient operations to clinic owners", () => {
  const owner = authorizeClinicMembership(userId, clinicId, {
    userId,
    clinicId,
    role: ClinicRole.OWNER,
    active: true,
  });
  assert.equal(
    authorizeClinicRole(owner, [ClinicRole.OWNER]).role,
    ClinicRole.OWNER,
  );

  const staff = authorizeClinicMembership(userId, clinicId, {
    userId,
    clinicId,
    role: ClinicRole.STAFF,
    active: true,
  });
  assert.throws(
    () => authorizeClinicRole(staff, [ClinicRole.OWNER]),
    ClinicRoleDeniedError,
  );
});

test("rejects malformed memberships and invalid role checks without crashing", () => {
  assert.throws(
    () =>
      authorizeClinicMembership(
        userId,
        clinicId,
        // @ts-expect-error intentional malformed record shape for validation
        { userId, clinicId, role: "NOT_A_ROLE" },
      ),
    ClinicAccessDeniedError,
  );

  assert.throws(
    () =>
      authorizeClinicRole(
        // @ts-expect-error intentional malformed membership
        { userId, clinicId, role: "NOT_A_ROLE" },
        [ClinicRole.OWNER],
      ),
    ClinicRoleDeniedError,
  );

  assert.throws(
    () =>
      authorizeClinicRole(
        { userId, clinicId, role: ClinicRole.OWNER },
        // @ts-expect-error intentional malformed allowed-role input
        ["NOT_A_ROLE"],
      ),
    ClinicRoleDeniedError,
  );
});

test("rejects a non-boolean active membership flag", () => {
  const membership = {
    userId,
    clinicId,
    role: ClinicRole.OWNER,
    active: true,
  };

  Object.assign(membership, { active: "true" });
  assert.throws(
    () => authorizeClinicMembership(userId, clinicId, membership),
    ClinicAccessDeniedError,
  );
});

test("denies a previously authorized user after membership revocation", () => {
  const membership = {
    userId,
    clinicId,
    role: ClinicRole.STAFF,
    active: true,
    revokedAt: null as Date | null,
  };

  assert.equal(
    authorizeClinicMembership(userId, clinicId, membership).role,
    ClinicRole.STAFF,
  );

  membership.revokedAt = new Date("2026-12-01T00:00:00.000Z");
  assert.throws(
    () => authorizeClinicMembership(userId, clinicId, membership),
    ClinicAccessDeniedError,
  );
});
