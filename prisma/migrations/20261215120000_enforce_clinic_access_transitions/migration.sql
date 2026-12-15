BEGIN;

ALTER TABLE public.platform_operator_audits
  DROP CONSTRAINT platform_audit_permission_check,
  ADD CONSTRAINT platform_audit_permission_check CHECK (
    permission IN (
      'VIEW_OVERVIEW', 'VIEW_CLINIC_DIRECTORY', 'VIEW_RECORDED_RECEIPTS',
      'VIEW_AUDIT_HISTORY', 'VIEW_SUPPORT_QUEUE', 'UPDATE_SUPPORT_TICKET',
      'MANAGE_CLINIC_ACCESS'
    )
  );

CREATE FUNCTION private.reject_clinic_access_transition_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Clinic access transitions are append-only'
    USING ERRCODE = '55000';
END;
$$;

REVOKE ALL ON FUNCTION private.reject_clinic_access_transition_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER clinic_access_transition_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON public.clinic_access_transitions
FOR EACH STATEMENT
EXECUTE FUNCTION private.reject_clinic_access_transition_mutation();

CREATE OR REPLACE FUNCTION private.can_access_insurance_storage_object(
  object_name text,
  access_mode text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  clinic_folder text := split_part(object_name, '/', 1);
  claim_folder text := split_part(object_name, '/', 2);
  document_folder text := split_part(object_name, '/', 3);
BEGIN
  IF array_length(string_to_array(object_name, '/'), 1) <> 4
    OR clinic_folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    OR claim_folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    OR document_folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    OR split_part(object_name, '/', 4) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png)$'
  THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.clinic_memberships membership
    JOIN public.insurance_claims claim
      ON claim."clinicId" = membership."clinicId"
     AND claim."id" = claim_folder::uuid
    JOIN public.insurance_documents document
      ON document."clinicId" = claim."clinicId"
     AND document."claimId" = claim."id"
     AND document."id" = document_folder::uuid
    WHERE membership."userId" = auth.uid()
      AND membership."clinicId" = clinic_folder::uuid
      AND membership."active" = true
      AND membership."revokedAt" IS NULL
      AND COALESCE((
        SELECT transition."toSuspended"
        FROM public.clinic_access_transitions transition
        WHERE transition."clinicId" = membership."clinicId"
        ORDER BY transition.version DESC
        LIMIT 1
      ), false) = false
      AND CASE access_mode
        WHEN 'read' THEN document."storagePath" = object_name
        WHEN 'upload' THEN document."status" IN ('REQUIRED', 'REJECTED')
          AND EXISTS (
            SELECT 1
            FROM public.insurance_document_storage_cleanup cleanup
            WHERE cleanup.storage_path = object_name
              AND cleanup.clinic_id = document."clinicId"
              AND cleanup.claim_id = document."claimId"
              AND cleanup.document_id = document."id"
          )
        WHEN 'delete' THEN EXISTS (
            SELECT 1
            FROM public.insurance_document_storage_cleanup cleanup
            WHERE cleanup.storage_path = object_name
              AND cleanup.clinic_id = document."clinicId"
              AND cleanup.claim_id = document."claimId"
              AND cleanup.document_id = document."id"
              AND document."storagePath" IS DISTINCT FROM object_name
          )
        ELSE false
      END
  );
END;
$$;

REVOKE ALL ON FUNCTION private.can_access_insurance_storage_object(text, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.can_access_insurance_storage_object(text, text)
  TO authenticated;

COMMIT;
