-- Read-only companion to migration-catalogue.sql (PostgreSQL 17).
WITH security_items AS (
  SELECT jsonb_build_array('routine', p.proname, pg_get_function_identity_arguments(p.oid),
    p.prosecdef, p.proconfig, p.prosrc, p.provolatile, p.prorettype::regtype::text,
    has_function_privilege('anon', p.oid, 'EXECUTE'),
    has_function_privilege('authenticated', p.oid, 'EXECUTE'),
    has_function_privilege('service_role', p.oid, 'EXECUTE')) AS item
  FROM pg_catalog.pg_proc p WHERE p.oid = to_regprocedure('public.can_access_insurance_storage_object(text,text)')
  UNION ALL
  SELECT jsonb_build_array('object policy', policyname, permissive, roles, cmd, qual, with_check)
  FROM pg_catalog.pg_policies WHERE schemaname='storage' AND tablename='objects'
)
SELECT encode(sha256(convert_to(jsonb_agg(item ORDER BY item::text COLLATE "C")::text,'UTF8')),'hex') AS digest
FROM security_items
WHERE current_setting('server_version_num')::int / 10000 = 17
  AND to_regprocedure('public.can_access_insurance_storage_object(text,text)') IS NOT NULL
  AND to_regnamespace('private') IS NULL
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='storage.objects'::regclass)
  AND NOT EXISTS (SELECT FROM pg_index WHERE indrelid IN
    (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace) AND NOT indisvalid)
  AND NOT EXISTS (SELECT FROM pg_constraint WHERE connamespace='public'::regnamespace AND NOT convalidated);
