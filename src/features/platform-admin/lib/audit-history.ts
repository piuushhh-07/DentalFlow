import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";

import { platformAdminIds } from "./authorization";

export function auditOperatorIds(env: Record<string, string | undefined>) {
  if (env.DENTALFLOW_PLATFORM_AUDIT_ENABLED !== "true") return [];
  const ids = env.DENTALFLOW_PLATFORM_AUDIT_USER_IDS;
  return platformAdminIds({
    DENTALFLOW_PLATFORM_ADMIN_ENABLED: env.DENTALFLOW_PLATFORM_ADMIN_ENABLED,
    DENTALFLOW_PLATFORM_ADMIN_USER_IDS: ids,
  });
}

const filterSchema = z.enum(["ALL", "AUTHORIZED", "DENIED", "MUTATIONS"]);
const PAGE_SIZE = 50;

export type AuditHistoryRow = {
  id: string;
  kind:
    | "ACCESS"
    | "CLINIC_ACCESS"
    | "SUPPORT"
    | "FEATURE_FLAG"
    | "CAMPAIGN"
    | "SUPPORT_REPLY"
    | "COUPON_DRAFT"
    | "COUPON";
  actorUserId: string;
  permission: string | null;
  action: string;
  outcome: string;
  targetId: string | null;
  detail: string | null;
  createdAt: Date;
};

export function auditHistoryFilter(value: unknown) {
  return filterSchema.catch("ALL").parse(value);
}

export async function readAuditHistory(
  db: Pick<PrismaClient, "$queryRaw">,
  filter: ReturnType<typeof auditHistoryFilter>,
  includeCommercialHistory = false,
  asOf = new Date(),
  includeExtendedHistory = false,
) {
  if (!Number.isFinite(+asOf)) throw new Error("Invalid audit date.");
  const start = new Date(+asOf - 30 * 24 * 60 * 60 * 1000);
  const commercialEvents = includeCommercialHistory
    ? Prisma.sql`
        UNION ALL
        SELECT 'FEATURE_FLAG'::text AS kind,
               'feature-flag:' || transition.id::text AS id,
               transition."actorUserId",
               NULL::text AS permission,
               'MANAGE_FEATURE_FLAGS'::text AS action,
               CASE WHEN transition.enabled THEN 'ENABLED' ELSE 'DISABLED' END
                 AS outcome,
               transition."clinicId"::text AS "targetId",
               transition."flagKey" || ' · ' || transition.reason ||
                 ' · v' || transition.version::text AS detail,
               transition."createdAt"
        FROM public.platform_feature_flag_transitions transition
        UNION ALL
        SELECT 'CAMPAIGN'::text AS kind,
               'campaign:' || revision.id::text AS id,
               revision."actorUserId",
               NULL::text AS permission,
               'MANAGE_PLATFORM_CAMPAIGNS'::text AS action,
               revision.state AS outcome,
               revision."campaignId"::text AS "targetId",
               revision.kind || ' · ' || revision.reason ||
                 ' · v' || revision.version::text AS detail,
               revision."createdAt"
        FROM public.platform_campaign_revisions revision
      `
    : Prisma.empty;

  // Newer ledgers are independently gated; never select reply copy, coupon
  // codes, provider offer IDs, or customer actors in the operator audit.
  const extendedEvents = includeExtendedHistory
    ? Prisma.sql`
        UNION ALL
        SELECT 'SUPPORT_REPLY'::text AS kind,
               'support-reply:' || reply.id::text AS id,
               reply."actorUserId",
               NULL::text AS permission,
               'UPDATE_SUPPORT_TICKET'::text AS action,
               'REPLY_RECORDED'::text AS outcome,
               reply."ticketId"::text AS "targetId",
               NULL::text AS detail,
               reply."createdAt"
        FROM public.support_ticket_replies reply
        WHERE reply."senderRole" = 'OPERATOR'
        UNION ALL
        SELECT 'COUPON_DRAFT'::text AS kind,
               'coupon-draft:' || draft.id::text AS id,
               draft."actorUserId",
               NULL::text AS permission,
               'MANAGE_PLATFORM_CAMPAIGNS'::text AS action,
               draft.state AS outcome,
               draft.id::text AS "targetId",
               'v' || draft.version::text AS detail,
               draft."createdAt"
        FROM public.platform_coupon_drafts draft
        UNION ALL
        SELECT 'COUPON'::text AS kind,
               'coupon:' || coupon.id::text AS id,
               coupon."actorUserId",
               NULL::text AS permission,
               'MANAGE_PLATFORM_CAMPAIGNS'::text AS action,
               coupon.state AS outcome,
               coupon.id::text AS "targetId",
               'v' || coupon.version::text AS detail,
               coupon."createdAt"
        FROM public.platform_coupons coupon
      `
    : Prisma.empty;

  const query = Prisma.sql`
    WITH events AS (
      SELECT 'ACCESS'::text AS kind,
             'operator:' || audit.id::text AS id,
             audit."actorUserId",
             audit.permission,
             audit.permission AS action,
             audit.outcome,
             NULL::text AS "targetId",
             NULL::text AS detail,
             audit."createdAt"
      FROM public.platform_operator_audits audit
      UNION ALL
      SELECT 'CLINIC_ACCESS'::text AS kind,
             'clinic-access:' || transition.id::text AS id,
             transition."actorUserId",
             NULL::text AS permission,
             'MANAGE_CLINIC_ACCESS'::text AS action,
             CASE WHEN transition."toSuspended"
               THEN 'SUSPENDED' ELSE 'REACTIVATED' END AS outcome,
             transition."clinicId"::text AS "targetId",
             transition.reason || ' · v' || transition.version::text AS detail,
             transition."createdAt"
      FROM public.clinic_access_transitions transition
      UNION ALL
      SELECT 'SUPPORT'::text AS kind,
             'support:' || transition.id::text AS id,
             transition."actorUserId",
             NULL::text AS permission,
             'UPDATE_SUPPORT_TICKET'::text AS action,
             transition."toStatus"::text AS outcome,
             transition."ticketId"::text AS "targetId",
             transition."fromStatus"::text || ' → ' ||
               transition."toStatus"::text AS detail,
             transition."createdAt"
      FROM public.support_ticket_transitions transition
      ${commercialEvents}
      ${extendedEvents}
    )
    SELECT id, kind, "actorUserId", permission, action, outcome, "targetId",
           detail, "createdAt"
    FROM events
    WHERE "createdAt" >= ${start}
      AND "createdAt" <= ${asOf}
      AND (
        ${filter === "ALL"}
        OR (${filter === "AUTHORIZED"} AND kind = 'ACCESS'
            AND outcome = 'AUTHORIZED')
        OR (${filter === "DENIED"} AND kind = 'ACCESS'
            AND outcome = 'DENIED')
        OR (${filter === "MUTATIONS"} AND kind <> 'ACCESS')
      )
    ORDER BY "createdAt" DESC, id DESC
    LIMIT ${PAGE_SIZE}
  `;
  return db.$queryRaw<AuditHistoryRow[]>(query);
}
