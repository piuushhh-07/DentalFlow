BEGIN;

ALTER TYPE public."PlatformOperatorRole" ADD VALUE 'SUPPORT_AGENT';

ALTER TABLE public.platform_operator_audits
  DROP CONSTRAINT platform_audit_permission_check,
  ADD CONSTRAINT platform_audit_permission_check CHECK (
    permission IN (
      'VIEW_OVERVIEW', 'VIEW_CLINIC_DIRECTORY', 'VIEW_RECORDED_RECEIPTS',
      'VIEW_AUDIT_HISTORY', 'VIEW_SUPPORT_QUEUE'
    )
  );

COMMIT;
