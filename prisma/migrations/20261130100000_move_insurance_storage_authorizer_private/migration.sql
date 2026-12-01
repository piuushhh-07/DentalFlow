-- Keep the SECURITY DEFINER authorization helper out of the exposed public RPC schema.
-- Storage policies continue to invoke the same authorization logic directly.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, service_role;
GRANT USAGE ON SCHEMA private TO authenticated;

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

ALTER POLICY insurance_documents_private_read ON storage.objects
  USING (
    bucket_id = 'dentalflow-insurance-private'
    AND private.can_access_insurance_storage_object(name, 'read')
  );

ALTER POLICY insurance_documents_private_upload ON storage.objects
  WITH CHECK (
    bucket_id = 'dentalflow-insurance-private'
    AND private.can_access_insurance_storage_object(name, 'upload')
  );

ALTER POLICY insurance_documents_private_cleanup ON storage.objects
  USING (
    bucket_id = 'dentalflow-insurance-private'
    AND private.can_access_insurance_storage_object(name, 'delete')
  );

DROP FUNCTION public.can_access_insurance_storage_object(text, text);
