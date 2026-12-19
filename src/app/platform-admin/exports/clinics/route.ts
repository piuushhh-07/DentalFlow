// Browser exports must use the operator cookie path and the operator proxy.
// Share all authorization, audit and CSV checks with the existing handler.
export { GET } from "@/app/api/platform-admin/exports/clinics/route";

export const dynamic = "force-dynamic";
