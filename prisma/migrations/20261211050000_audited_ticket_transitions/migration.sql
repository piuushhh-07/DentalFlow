BEGIN;

ALTER TABLE public.platform_operator_audits
  DROP CONSTRAINT platform_audit_permission_check,
  ADD CONSTRAINT platform_audit_permission_check CHECK (
    permission IN (
      'VIEW_OVERVIEW', 'VIEW_CLINIC_DIRECTORY', 'VIEW_RECORDED_RECEIPTS',
      'VIEW_AUDIT_HISTORY', 'VIEW_SUPPORT_QUEUE', 'UPDATE_SUPPORT_TICKET'
    )
  );

CREATE TABLE public.support_ticket_transitions (
  id UUID NOT NULL,
  "ticketId" UUID NOT NULL,
  "actorUserId" UUID NOT NULL,
  "fromStatus" public."SupportTicketStatus" NOT NULL,
  "toStatus" public."SupportTicketStatus" NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT support_ticket_transitions_pkey PRIMARY KEY (id),
  CONSTRAINT support_transition_ticket_fk FOREIGN KEY ("ticketId")
    REFERENCES public.support_tickets (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT support_transition_valid CHECK (
    ("fromStatus" = 'OPEN' AND "toStatus" = 'IN_PROGRESS')
    OR ("fromStatus" = 'IN_PROGRESS' AND "toStatus" = 'RESOLVED')
    OR ("fromStatus" = 'RESOLVED' AND "toStatus" = 'CLOSED')
  )
);
CREATE INDEX support_transition_ticket_time_idx
  ON public.support_ticket_transitions ("ticketId", "createdAt");

ALTER TABLE public.support_ticket_transitions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.support_ticket_transitions FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER support_transition_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON public.support_ticket_transitions
FOR EACH STATEMENT EXECUTE FUNCTION private.reject_platform_audit_mutation();

COMMIT;
