BEGIN;

ALTER TABLE public.platform_operator_audits
  DROP CONSTRAINT platform_audit_permission_check,
  ADD CONSTRAINT platform_audit_permission_check CHECK (
    permission IN (
      'VIEW_OVERVIEW', 'VIEW_CLINIC_DIRECTORY', 'VIEW_RECORDED_RECEIPTS',
      'VIEW_AUDIT_HISTORY', 'VIEW_SUPPORT_QUEUE', 'UPDATE_SUPPORT_TICKET',
      'MANAGE_CLINIC_ACCESS', 'MANAGE_FEATURE_FLAGS',
      'VIEW_PLATFORM_CAMPAIGNS', 'MANAGE_PLATFORM_CAMPAIGNS'
    )
  );

CREATE TABLE public.platform_feature_flag_transitions (
  "id" UUID NOT NULL,
  "clinicId" UUID NOT NULL,
  "flagKey" VARCHAR(64) NOT NULL,
  "actorUserId" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "enabled" BOOLEAN NOT NULL,
  "expiresAt" TIMESTAMPTZ(6),
  "reason" VARCHAR(32) NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT platform_feature_flag_transitions_pkey PRIMARY KEY ("id"),
  CONSTRAINT platform_feature_flag_clinic_fk
    FOREIGN KEY ("clinicId") REFERENCES public.clinics ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT platform_feature_flag_version_key
    UNIQUE ("clinicId", "flagKey", "version"),
  CONSTRAINT platform_feature_flag_positive_version CHECK ("version" > 0),
  CONSTRAINT platform_feature_flag_known_key CHECK (
    "flagKey" IN ('CLINIC_SETUP_GUIDANCE', 'PLATFORM_CAMPAIGNS')
  ),
  CONSTRAINT platform_feature_flag_expiry CHECK (
    ("enabled" AND "expiresAt" IS NOT NULL)
    OR (NOT "enabled" AND "expiresAt" IS NULL)
  ),
  CONSTRAINT platform_feature_flag_reason CHECK (
    ("enabled" AND "reason" IN ('PILOT', 'EXPANSION'))
    OR (NOT "enabled" AND "reason" IN ('PAUSE', 'COMPLETED'))
  )
);

CREATE INDEX platform_feature_flag_latest_idx
  ON public.platform_feature_flag_transitions ("clinicId", "flagKey", version DESC);

CREATE TABLE public.platform_campaign_revisions (
  "id" UUID NOT NULL,
  "campaignId" UUID NOT NULL,
  "actorUserId" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "kind" VARCHAR(16) NOT NULL,
  "title" VARCHAR(120) NOT NULL,
  "body" VARCHAR(1000) NOT NULL,
  "startsAt" TIMESTAMPTZ(6) NOT NULL,
  "endsAt" TIMESTAMPTZ(6) NOT NULL,
  "state" VARCHAR(16) NOT NULL,
  "reason" VARCHAR(32) NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT platform_campaign_revisions_pkey PRIMARY KEY ("id"),
  CONSTRAINT platform_campaign_version_key UNIQUE ("campaignId", "version"),
  CONSTRAINT platform_campaign_positive_version CHECK ("version" > 0),
  CONSTRAINT platform_campaign_kind CHECK (
    "kind" IN ('ANNOUNCEMENT', 'PROMOTION')
  ),
  CONSTRAINT platform_campaign_title CHECK (length(trim("title")) > 0),
  CONSTRAINT platform_campaign_body CHECK (length(trim("body")) > 0),
  CONSTRAINT platform_campaign_window CHECK ("endsAt" > "startsAt"),
  CONSTRAINT platform_campaign_state CHECK (
    "state" IN ('PUBLISHED', 'CANCELLED')
  ),
  CONSTRAINT platform_campaign_reason CHECK (
    "reason" IN ('CREATED', 'EDITED', 'CANCELLED')
  )
);

CREATE INDEX platform_campaign_latest_idx
  ON public.platform_campaign_revisions ("campaignId", version DESC);
CREATE INDEX platform_campaign_visibility_idx
  ON public.platform_campaign_revisions ("state", "startsAt", "endsAt");

ALTER TABLE public.platform_feature_flag_transitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_campaign_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.platform_feature_flag_transitions
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.platform_campaign_revisions
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.reject_platform_control_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Platform control history is append-only'
    USING ERRCODE = '55000';
END;
$$;

REVOKE ALL ON FUNCTION private.reject_platform_control_history_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER platform_feature_flag_transition_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON public.platform_feature_flag_transitions
FOR EACH STATEMENT
EXECUTE FUNCTION private.reject_platform_control_history_mutation();

CREATE TRIGGER platform_campaign_revision_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON public.platform_campaign_revisions
FOR EACH STATEMENT
EXECUTE FUNCTION private.reject_platform_control_history_mutation();

COMMIT;
