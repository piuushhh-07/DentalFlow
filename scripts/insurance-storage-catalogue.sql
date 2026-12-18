-- Read-only launch-gate evidence; deliberately excludes clinic/patient data.
SELECT
  (SELECT count(*) FROM public._prisma_migrations
   WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS completed_migrations,
  (SELECT count(*) FROM public._prisma_migrations
   WHERE finished_at IS NULL AND rolled_back_at IS NULL) AS unfinished_migrations,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'can_access_insurance_storage_object')
    AS exposed_legacy_helpers,
  (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'private' AND p.proname = 'can_access_insurance_storage_object'
     AND p.prosecdef AND p.provolatile = 's' AND 'search_path=""' = ANY(p.proconfig))
    AS reviewed_private_helpers,
  (SELECT count(*) FROM pg_policies
   WHERE schemaname = 'storage' AND tablename = 'objects'
     AND (coalesce(qual, '') LIKE '%private.can_access_insurance_storage_object%'
       OR coalesce(with_check, '') LIKE '%private.can_access_insurance_storage_object%'))
    AS private_helper_policies,
  (SELECT count(*) FROM storage.buckets
   WHERE id = 'dentalflow-insurance-private' AND public = false)
    AS private_insurance_buckets;
