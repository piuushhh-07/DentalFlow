BEGIN;

CREATE TABLE public.support_ticket_replies (
  "id" UUID NOT NULL,
  "ticketId" UUID NOT NULL,
  "clinicId" UUID NOT NULL,
  "actorUserId" UUID NOT NULL,
  "body" VARCHAR(4000) NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT support_ticket_replies_pkey PRIMARY KEY ("id"),
  CONSTRAINT support_ticket_replies_ticket_fk
    FOREIGN KEY ("ticketId") REFERENCES public.support_tickets ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT support_ticket_replies_clinic_fk
    FOREIGN KEY ("clinicId") REFERENCES public.clinics ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT support_ticket_reply_body CHECK (length(trim("body")) BETWEEN 1 AND 4000)
);

CREATE INDEX support_reply_ticket_time_idx
  ON public.support_ticket_replies ("ticketId", "createdAt");

ALTER TABLE public.support_ticket_replies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.support_ticket_replies
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER support_ticket_reply_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON public.support_ticket_replies
FOR EACH STATEMENT
EXECUTE FUNCTION private.reject_platform_control_history_mutation();

COMMIT;
