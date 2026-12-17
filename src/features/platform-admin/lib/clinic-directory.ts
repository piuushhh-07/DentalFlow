import { Prisma, type PrismaClient } from "@prisma/client";

import {
  resolveClinicFeatureFlagStates,
  type ClinicFeatureFlagTransition,
} from "../../feature-flags/lib/clinic-feature-flags";
import { platformSubscriptionStates } from "./overview-repository";

const PAGE_SIZE = 25;
const MAX_PAGE = 1000;

type SearchParams = Record<string, string | string[] | undefined>;

export function clinicDirectoryFilters(params: SearchParams) {
  const search = typeof params.q === "string" ? params.q.trim() : "";
  const q = search.length <= 80 ? search : "";
  const status =
    typeof params.status === "string" &&
    platformSubscriptionStates.some((state) => state === params.status)
      ? params.status
      : "";
  const registered =
    typeof params.registered === "string" &&
    ["7", "30", "90"].includes(params.registered)
      ? params.registered
      : "";
  const page =
    typeof params.page === "string" && /^[1-9][0-9]{0,3}$/.test(params.page)
      ? Math.min(MAX_PAGE, Number(params.page))
      : 1;
  return { q, status, registered, page };
}

export function clinicDirectoryHref(
  filters: ReturnType<typeof clinicDirectoryFilters>,
  page: number,
) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.status) params.set("status", filters.status);
  if (filters.registered) params.set("registered", filters.registered);
  params.set("page", String(page));
  return `/platform-admin/clinics?${params.toString()}`;
}

export function clinicDirectoryExportHref(
  filters: ReturnType<typeof clinicDirectoryFilters>,
) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.status) params.set("status", filters.status);
  if (filters.registered) params.set("registered", filters.registered);
  const query = params.toString();
  return "/api/platform-admin/exports/clinics" + (query ? "?" + query : "");
}

export function clinicDirectoryExportFilters(params: URLSearchParams) {
  const allowed = ["q", "status", "registered"] as const;
  if (
    Array.from(params.keys()).some(
      (key) => !allowed.some((field) => field === key),
    ) ||
    allowed.some((key) => params.getAll(key).length > 1)
  ) {
    return null;
  }
  const raw = {
    q: params.get("q") ?? "",
    status: params.get("status") ?? "",
    registered: params.get("registered") ?? "",
  };
  const filters = clinicDirectoryFilters(raw);
  if (
    filters.q !== raw.q.trim() ||
    filters.status !== raw.status ||
    filters.registered !== raw.registered
  ) {
    return null;
  }
  return filters;
}

type ExportRow = {
  id: string;
  name: string;
  status: string;
  suspended: boolean;
  planCode: string;
};

export async function readClinicDirectoryExport(
  db: Pick<PrismaClient, "$queryRaw">,
  filters: ReturnType<typeof clinicDirectoryFilters>,
  now = new Date(),
) {
  const { q, status, registered } = filters;
  const cutoff = new Date(now.getTime() - Number(registered) * 86_400_000);
  return db.$queryRaw<ExportRow[]>`
    SELECT clinic.id, clinic.name,
           COALESCE(latest.status::text, 'NO_SUBSCRIPTION') AS status,
           COALESCE(access."toSuspended", false) AS suspended,
           COALESCE(latest."planCode", '') AS "planCode"
    FROM public.clinics clinic
    LEFT JOIN LATERAL (
      SELECT subscription.status, plan.code AS "planCode"
      FROM public.clinic_subscriptions subscription
      LEFT JOIN public.billing_plan_versions plan
        ON plan.id = subscription."planVersionId"
      WHERE subscription."clinicId" = clinic.id
      ORDER BY subscription."createdAt" DESC, subscription.id DESC
      LIMIT 1
    ) latest ON true
    LEFT JOIN LATERAL (
      SELECT transition."toSuspended"
      FROM public.clinic_access_transitions transition
      WHERE transition."clinicId" = clinic.id
      ORDER BY transition.version DESC
      LIMIT 1
    ) access ON true
    WHERE strpos(lower(clinic.name), lower(${q})) > 0
      AND (${status} = '' OR COALESCE(latest.status::text, 'NO_SUBSCRIPTION') = ${status})
      AND (${registered} = '' OR clinic."createdAt" >= ${cutoff})
    ORDER BY clinic."createdAt" DESC, clinic.id DESC
    LIMIT 1001
  `;
}

type DirectoryRow = {
  id: string;
  name: string;
  createdAt: Date;
  status: string;
  suspended: boolean;
  accessVersion: number;
  accessChangedAt: Date | null;
  setupGuidanceEnabled: boolean | null;
  setupGuidanceExpiresAt: Date | null;
  setupGuidanceVersion: number | null;
  campaignsEnabled: boolean | null;
  campaignsExpiresAt: Date | null;
  campaignsVersion: number | null;
};

export async function readClinicDirectory(
  db: Pick<PrismaClient, "$queryRaw">,
  filters: ReturnType<typeof clinicDirectoryFilters>,
  includeFeatureFlags = false,
) {
  const { q, status, registered, page } = clinicDirectoryFilters({
    q: filters.q,
    status: filters.status,
    registered: filters.registered,
    page: String(filters.page),
  });
  const cutoff = new Date(Date.now() - Number(registered) * 86_400_000);
  const flagColumns = includeFeatureFlags
    ? Prisma.sql`
        setup_flag.enabled AS "setupGuidanceEnabled",
        setup_flag."expiresAt" AS "setupGuidanceExpiresAt",
        setup_flag.version AS "setupGuidanceVersion",
        campaign_flag.enabled AS "campaignsEnabled",
        campaign_flag."expiresAt" AS "campaignsExpiresAt",
        campaign_flag.version AS "campaignsVersion"
      `
    : Prisma.sql`
        NULL::boolean AS "setupGuidanceEnabled",
        NULL::timestamptz AS "setupGuidanceExpiresAt",
        NULL::integer AS "setupGuidanceVersion",
        NULL::boolean AS "campaignsEnabled",
        NULL::timestamptz AS "campaignsExpiresAt",
        NULL::integer AS "campaignsVersion"
      `;
  const flagJoins = includeFeatureFlags
    ? Prisma.sql`
        LEFT JOIN LATERAL (
          SELECT transition.enabled, transition."expiresAt", transition.version
          FROM public.platform_feature_flag_transitions transition
          WHERE transition."clinicId" = clinic.id
            AND transition."flagKey" = 'CLINIC_SETUP_GUIDANCE'
          ORDER BY transition.version DESC
          LIMIT 1
        ) setup_flag ON true
        LEFT JOIN LATERAL (
          SELECT transition.enabled, transition."expiresAt", transition.version
          FROM public.platform_feature_flag_transitions transition
          WHERE transition."clinicId" = clinic.id
            AND transition."flagKey" = 'PLATFORM_CAMPAIGNS'
          ORDER BY transition.version DESC
          LIMIT 1
        ) campaign_flag ON true
      `
    : Prisma.empty;
  const rows = await db.$queryRaw<DirectoryRow[]>`
    SELECT clinic.id, clinic.name, clinic."createdAt",
           COALESCE(latest.status::text, 'NO_SUBSCRIPTION') AS status,
           COALESCE(access."toSuspended", false) AS suspended,
           COALESCE(access.version, 0)::int AS "accessVersion",
           access."createdAt" AS "accessChangedAt",
           ${flagColumns}
    FROM public.clinics clinic
    LEFT JOIN LATERAL (
      SELECT subscription.status
      FROM public.clinic_subscriptions subscription
      WHERE subscription."clinicId" = clinic.id
      ORDER BY subscription."createdAt" DESC, subscription.id DESC
      LIMIT 1
    ) latest ON true
    LEFT JOIN LATERAL (
      SELECT transition."toSuspended", transition.version, transition."createdAt"
      FROM public.clinic_access_transitions transition
      WHERE transition."clinicId" = clinic.id
      ORDER BY transition.version DESC
      LIMIT 1
    ) access ON true
    ${flagJoins}
    WHERE strpos(lower(clinic.name), lower(${q})) > 0
      AND (${status} = '' OR COALESCE(latest.status::text, 'NO_SUBSCRIPTION') = ${status})
      AND (${registered} = '' OR clinic."createdAt" >= ${cutoff})
    ORDER BY clinic."createdAt" DESC, clinic.id DESC
    LIMIT ${PAGE_SIZE + 1} OFFSET ${(page - 1) * PAGE_SIZE}
  `;
  const now = new Date();
  return {
    rows: rows.slice(0, PAGE_SIZE).map((row) => {
      const transitions: ClinicFeatureFlagTransition[] = [
        {
          flagKey: "CLINIC_SETUP_GUIDANCE",
          enabled: row.setupGuidanceEnabled ?? false,
          expiresAt: row.setupGuidanceExpiresAt,
          version: row.setupGuidanceVersion ?? 0,
        },
        {
          flagKey: "PLATFORM_CAMPAIGNS",
          enabled: row.campaignsEnabled ?? false,
          expiresAt: row.campaignsExpiresAt,
          version: row.campaignsVersion ?? 0,
        },
      ];
      const featureFlags = resolveClinicFeatureFlagStates(transitions, now);
      return {
        id: row.id,
        name: row.name,
        createdAt: row.createdAt,
        status: row.status,
        suspended: row.suspended,
        accessVersion: row.accessVersion,
        accessChangedAt: row.accessChangedAt,
        featureFlags,
      };
    }),
    hasNext: rows.length > PAGE_SIZE && page < MAX_PAGE,
    page,
  };
}
