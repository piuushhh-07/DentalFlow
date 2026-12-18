# Hosted private Storage catalogue evidence

The [read-only catalogue query](../scripts/insurance-storage-catalogue.sql)
was executed against the reviewed production and staging projects on
18 December 2026 IST. It selects only schema metadata and counts and
does not retrieve any clinic, patient, file or user records.

| Observation                                                   | Production | Staging |
| ------------------------------------------------------------- | ---------: | ------: |
| Completed migrations                                          |         53 |      70 |
| Unfinished migrations                                         |          0 |       0 |
| Public legacy insurance helper                                |          1 |       0 |
| Stable private SECURITY DEFINER helper with empty search path |          0 |       1 |
| Policies referencing the private helper                       |          0 |       3 |
| Private insurance bucket                                      |          1 |       1 |

With 80 migration files in the repository, 27 production migrations and
10 staging migrations remain unapplied. The latest security advisor still
flags leaked-password protection in both projects and the legacy security
definer helper in production. Neither catalogue counts nor advisor results
prove tenant access denial at runtime. Keep gates 5 and 6 open. Apply no
migration and change no hosted setting until recovery and migration control
approvals are documented. This query does not repair or modify checksums.

After an approved rollout, rerun the query and verify the application and
Storage access with the dedicated synthetic owner, staff, revoked user and
foreign clinic. Also run the existing effective privilege and migration
catalogue checks before granting launch approval.
