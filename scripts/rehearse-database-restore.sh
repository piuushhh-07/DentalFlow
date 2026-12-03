#!/usr/bin/env bash
set -euo pipefail

# All database commands run over a Unix socket inside this new container.
# No host ports, credentials, bind mounts or existing databases are used.
container=$(docker run --detach --network none --env POSTGRES_PASSWORD=synthetic postgres:17)
trap 'docker rm -f "$container" >/dev/null' EXIT
for attempt in {1..60}; do
  # The entrypoint uses a temporary socket server before starting the final server.
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
docker exec "$container" createdb -U postgres source_clinic
docker exec "$container" createdb -U postgres restored_clinic
psql_in() {
  docker exec -i "$container" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$1" "${@:2}"
}

./node_modules/.bin/prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script | psql_in source_clinic
psql_in source_clinic <<'SQL'
BEGIN;
INSERT INTO clinics (id, name, "publicBookingSlug", "updatedAt")
VALUES ('10000000-0000-4000-8000-000000000001', 'Rehearsal A', 'rehearsal-a', now()),
       ('10000000-0000-4000-8000-000000000002', 'Rehearsal B', 'rehearsal-b', now());
INSERT INTO user_profiles (id, "updatedAt") SELECT gen_random_uuid(), now() FROM clinics;
INSERT INTO clinic_memberships (id, "clinicId", "userId", role, "updatedAt")
SELECT gen_random_uuid(), c.id, u.id, 'OWNER', now()
FROM (SELECT id, row_number() OVER (ORDER BY id) AS n FROM clinics) c
JOIN (SELECT id, row_number() OVER (ORDER BY id) AS n FROM user_profiles) u USING (n);
INSERT INTO patients (id, "clinicId", "fullName", "phoneNumber", "normalizedPhone", "updatedAt")
SELECT gen_random_uuid(), id, name || ' synthetic patient', '9990000000', '9990000000', now() FROM clinics;
INSERT INTO billing_trial_claims ("ownerId", "clinicId") SELECT "userId", "clinicId" FROM clinic_memberships;
COMMIT;
SQL

snapshot() {
  psql_in "$1" -Atc '
    SELECT c.id, c.name, p.id, p."fullName", m."userId", m.role, t."claimedAt"
    FROM clinics c
    JOIN patients p ON p."clinicId" = c.id
    JOIN clinic_memberships m ON m."clinicId" = c.id
    JOIN billing_trial_claims t ON t."clinicId" = c.id AND t."ownerId" = m."userId"
    ORDER BY c.id'
}
expected=$(snapshot source_clinic)
[[ $(wc -l <<< "$expected") -eq 2 ]]
docker exec "$container" pg_dump -U postgres -Fc -f /tmp/synthetic-clinics.dump source_clinic
start=$SECONDS
docker exec "$container" pg_restore -U postgres --exit-on-error --single-transaction -d restored_clinic /tmp/synthetic-clinics.dump
actual=$(snapshot restored_clinic)
[[ "$actual" == "$expected" ]]
echo "Recovered and matched both synthetic clinics, patients, owner memberships and trial claims in $((SECONDS - start))s."
