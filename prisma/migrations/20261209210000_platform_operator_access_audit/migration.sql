BEGIN;

CREATE TABLE public.platform_operator_audits (
  id UUID NOT NULL,
  "actorUserId" UUID NOT NULL,
  permission VARCHAR(40) NOT NULL,
  outcome VARCHAR(16) NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT platform_operator_audits_pkey PRIMARY KEY (id),
  CONSTRAINT platform_audit_permission_check CHECK (
    permission IN ('VIEW_OVERVIEW', 'VIEW_CLINIC_DIRECTORY', 'VIEW_RECORDED_RECEIPTS')
  ),
  CONSTRAINT platform_audit_outcome_check CHECK (
    outcome IN ('AUTHORIZED', 'DENIED')
  )
);

CREATE INDEX platform_audit_actor_time_idx
  ON public.platform_operator_audits ("actorUserId", "createdAt");
CREATE INDEX platform_audit_time_idx
  ON public.platform_operator_audits ("createdAt");

ALTER TABLE public.platform_operator_audits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.platform_operator_audits FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.reject_platform_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Platform audit records are append-only' USING ERRCODE = '55000';
END;
$$;

REVOKE ALL ON FUNCTION private.reject_platform_audit_mutation() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER platform_audit_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON public.platform_operator_audits
FOR EACH STATEMENT EXECUTE FUNCTION private.reject_platform_audit_mutation();

COMMIT;
