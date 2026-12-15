BEGIN;

CREATE TABLE public.clinic_access_transitions (
  "id" UUID NOT NULL,
  "clinicId" UUID NOT NULL,
  "actorUserId" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "fromSuspended" BOOLEAN NOT NULL,
  "toSuspended" BOOLEAN NOT NULL,
  "reason" VARCHAR(32) NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT clinic_access_transitions_pkey PRIMARY KEY ("id"),
  CONSTRAINT clinic_access_transition_clinic_fk
    FOREIGN KEY ("clinicId") REFERENCES public.clinics ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT clinic_access_transition_version_key UNIQUE ("clinicId", "version"),
  CONSTRAINT clinic_access_transition_positive_version CHECK ("version" > 0),
  CONSTRAINT clinic_access_transition_changed CHECK ("fromSuspended" <> "toSuspended"),
  CONSTRAINT clinic_access_transition_reason CHECK (
    ("toSuspended" AND "reason" IN ('SECURITY', 'POLICY', 'OWNER_REQUEST'))
    OR (NOT "toSuspended" AND "reason" IN ('RESOLVED', 'OWNER_REQUEST'))
  )
);

ALTER TABLE public.clinic_access_transitions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.clinic_access_transitions FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
