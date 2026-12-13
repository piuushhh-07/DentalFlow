-- PostgreSQL 17, public schema visible on the search path. One read-only
-- statement for both the isolated migration replay and hosted inspection.
-- The drill has a deliberately minimal ledger. Check its history separately.
WITH app_tables AS (
  SELECT oid, relname, relkind, relrowsecurity, relforcerowsecurity
  FROM pg_catalog.pg_class
  WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
    AND relname <> '_prisma_migrations'
), definitions (category, item) AS (
  SELECT 'tables', jsonb_build_array(relname, relkind, relrowsecurity, relforcerowsecurity)
  FROM app_tables
  UNION ALL
  SELECT 'columns', jsonb_build_array(t.relname, a.attnum, a.attname,
    format_type(a.atttypid, a.atttypmod), a.attndims, a.attnotnull,
    a.attidentity, a.attgenerated, pg_get_expr(d.adbin, d.adrelid))
  FROM app_tables t
  JOIN pg_catalog.pg_attribute a ON a.attrelid = t.oid
  LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = t.oid AND d.adnum = a.attnum
  WHERE a.attnum > 0 AND NOT a.attisdropped
  UNION ALL
  SELECT 'enums', jsonb_build_array(typ.typname, jsonb_agg(e.enumlabel ORDER BY e.enumsortorder))
  FROM pg_catalog.pg_type typ
  JOIN pg_catalog.pg_enum e ON e.enumtypid = typ.oid
  WHERE typ.typnamespace = 'public'::regnamespace
  GROUP BY typ.typname
  UNION ALL
  SELECT 'constraints', jsonb_build_array(t.relname, c.conname, c.contype,
    pg_get_constraintdef(c.oid), c.convalidated, c.condeferrable, c.condeferred)
  FROM app_tables t JOIN pg_catalog.pg_constraint c ON c.conrelid = t.oid
  UNION ALL
  SELECT 'indexes', jsonb_build_array(t.relname, pg_get_indexdef(i.indexrelid),
    i.indisvalid, i.indisready, i.indislive)
  FROM app_tables t JOIN pg_catalog.pg_index i ON i.indrelid = t.oid
  UNION ALL
  SELECT 'triggers', jsonb_build_array(t.relname, pg_get_triggerdef(g.oid), g.tgenabled)
  FROM app_tables t JOIN pg_catalog.pg_trigger g ON g.tgrelid = t.oid
  WHERE NOT g.tgisinternal
  UNION ALL
  SELECT 'policies', jsonb_build_array(t.relname, p.policyname, p.permissive,
    p.roles, p.cmd, p.qual, p.with_check)
  FROM app_tables t JOIN pg_catalog.pg_policies p ON p.tablename = t.relname
  WHERE p.schemaname = 'public'
)
SELECT category, count(*) AS objects,
  encode(sha256(convert_to(jsonb_agg(item ORDER BY item::text COLLATE "C")::text, 'UTF8')), 'hex') AS digest
FROM definitions
GROUP BY category
ORDER BY category COLLATE "C";
