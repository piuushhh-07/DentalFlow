# Staging Insurance Storage Security Snapshot — 2026-12-02

## Scope

Read-only inspection of the Supabase project `dentalflow-staging` (`zlloccntplmjtmqpntiy`) on 2026-12-02. This is a point-in-time staging snapshot only. It is not a production audit, an end-to-end authorization test, or a security certification.

No database objects, policies, grants, rows, secrets, or environment variables were changed during this inspection.

## Findings

### Private-schema relocation migration

The Prisma migration `20261130100000_move_insurance_storage_authorizer_private` has no completed row in `public._prisma_migrations` in the inspected staging database.

The migration file is present in the repository on `master`. It creates `private.can_access_insurance_storage_object(text, text)`, grants schema usage and function execution to `authenticated`, updates the three insurance Storage policies to call the private helper, and drops the old public helper.

Do not infer that the migration is applied from the file's presence in Git. It remains unapplied in this staging snapshot.

### Current public helper

The database currently contains `public.can_access_insurance_storage_object(text, text)` with:

- `SECURITY DEFINER` enabled.
- An explicitly empty `search_path`.
- `EXECUTE` granted to `authenticated` and `postgres` in the inspected privilege view.

### Storage policy references

All three policies on `storage.objects` for bucket `dentalflow-insurance-private` still call the public helper:

- `insurance_documents_private_read`: SELECT policy using authorization mode `read`.
- `insurance_documents_private_upload`: INSERT policy using authorization mode `upload`.
- `insurance_documents_private_cleanup`: DELETE policy using authorization mode `delete`.

The policy expressions constrain the bucket ID and pass the object name to the helper. The helper checks membership, clinic, claim, document, and storage-path relationships.

## Recommended next step

Review the relocation migration against the deployed Storage policy behavior and test it on a verified disposable Supabase project with at least two synthetic clinics and authenticated users. Verify read, upload, and cleanup allow/deny cases before considering staging or production application.

Do not apply the migration to staging or production as part of this documentation change. Production state and the deployed Prisma runtime role were not verified by this snapshot.

## Evidence limitations

- This inspection queried staging only.
- The migration ledger result is based on `public._prisma_migrations`.
- Policy definitions and function ACLs were inspected; direct Storage API requests under two separate clinic identities were not executed.
- No runtime Prisma identity was established.
- No claim is made that tenant isolation or insurance object authorization is fully verified.
