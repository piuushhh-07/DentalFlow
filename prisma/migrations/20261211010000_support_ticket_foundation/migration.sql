BEGIN;

CREATE TYPE public."SupportTicketCategory" AS ENUM (
  'ACCOUNT', 'SUBSCRIPTION', 'WORKSPACE', 'TECHNICAL'
);
CREATE TYPE public."SupportTicketPriority" AS ENUM ('NORMAL', 'HIGH');
CREATE TYPE public."SupportTicketStatus" AS ENUM (
  'OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'
);

CREATE TABLE public.support_tickets (
  "id" UUID NOT NULL,
  "clinicId" UUID NOT NULL,
  "requesterUserId" UUID NOT NULL,
  "category" public."SupportTicketCategory" NOT NULL,
  "priority" public."SupportTicketPriority" NOT NULL DEFAULT 'NORMAL',
  "status" public."SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT support_tickets_pkey PRIMARY KEY ("id"),
  CONSTRAINT support_ticket_requester_fk
    FOREIGN KEY ("requesterUserId", "clinicId")
    REFERENCES public.clinic_memberships ("userId", "clinicId")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX support_ticket_clinic_time_idx
  ON public.support_tickets ("clinicId", "createdAt", "id");
CREATE INDEX support_ticket_requester_idx
  ON public.support_tickets ("requesterUserId", "clinicId");
CREATE INDEX support_ticket_status_time_idx
  ON public.support_tickets ("status", "createdAt");

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.support_tickets FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
