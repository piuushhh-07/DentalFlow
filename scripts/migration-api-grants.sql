-- PostgreSQL 17. Count effective table privileges independently of RLS.
-- This reads the catalogue only. It never attempts a privileged operation.
WITH access AS (
  SELECT role_name,
    c.relname IN ('billing_plan_versions', 'clinic_subscriptions', 'billing_payments') AS billing,
    pg_catalog.has_table_privilege(role_name, c.oid,
      'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') AS permitted
  FROM (VALUES ('anon'), ('authenticated'), ('service_role')) AS roles(role_name)
  CROSS JOIN pg_catalog.pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
    AND c.relname <> '_prisma_migrations'
)
SELECT role_name,
  count(*) FILTER (WHERE billing) AS billing_tables,
  count(*) FILTER (WHERE billing AND permitted) AS billing_with_privileges,
  count(*) FILTER (WHERE NOT billing AND permitted) AS other_with_privileges
FROM access
GROUP BY role_name
ORDER BY role_name COLLATE "C";
