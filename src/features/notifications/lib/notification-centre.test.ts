import assert from "node:assert/strict";
import test from "node:test";

import {
  notificationCentreEnabled,
  readNotificationCentre,
} from "./notification-centre";

test("notification centre is disabled by default", () => {
  assert.equal(notificationCentreEnabled({}), false);
  assert.equal(
    notificationCentreEnabled({
      DENTALFLOW_NOTIFICATION_CENTRE_ENABLED: "true",
    }),
    true,
  );
});

test("staff never query billing or disabled support data", async () => {
  const db = {} as Parameters<typeof readNotificationCentre>[0];
  const data = await readNotificationCentre(
    db,
    { clinicId: "clinic", userId: "staff", role: "STAFF" },
    { supportEnabled: false, now: new Date() },
  );
  assert.deepEqual(data, {
    reminder: null,
    events: [],
    supportAvailable: false,
  });
});
