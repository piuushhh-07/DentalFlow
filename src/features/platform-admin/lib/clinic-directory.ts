import type { PrismaClient } from "@prisma/client";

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

type DirectoryRow = {
  id: string;
  name: string;
  createdAt: Date;
  status: string;
  suspended: boolean;
  accessVersion: number;
  accessChangedAt: Date | null;
};

export async function readClinicDirectory(
  db: Pick<PrismaClient, "$queryRaw">,
  filters: ReturnType<typeof clinicDirectoryFilters>,
) {
  const { q, status, registered, page } = clinicDirectoryFilters({
    q: filters.q,
    status: filters.status,
    registered: filters.registered,
    page: String(filters.page),
  });
  const cutoff = new Date(Date.now() - Number(registered) * 86_400_000);
  const rows = await db.$queryRaw<DirectoryRow[]>`
    SELECT clinic.id, clinic.name, clinic."createdAt",
           COALESCE(latest.status::text, 'NO_SUBSCRIPTION') AS status,
           COALESCE(access."toSuspended", false) AS suspended,
           COALESCE(access.version, 0)::int AS "accessVersion",
           access."createdAt" AS "accessChangedAt"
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
    WHERE strpos(lower(clinic.name), lower(${q})) > 0
      AND (${status} = '' OR COALESCE(latest.status::text, 'NO_SUBSCRIPTION') = ${status})
      AND (${registered} = '' OR clinic."createdAt" >= ${cutoff})
    ORDER BY clinic."createdAt" DESC, clinic.id DESC
    LIMIT ${PAGE_SIZE + 1} OFFSET ${(page - 1) * PAGE_SIZE}
  `;
  return {
    rows: rows.slice(0, PAGE_SIZE),
    hasNext: rows.length > PAGE_SIZE && page < MAX_PAGE,
    page,
  };
}
