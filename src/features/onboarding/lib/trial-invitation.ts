import { z } from "zod";
import { DENTALFLOW_COMMERCIAL_PLANS } from "@/features/billing/lib/billing-commercial-plans";

const invitations = z.array(
  z.object({ ownerId: z.string().uuid(), planCode: z.string() }).strict(),
);

// Read only from server configuration. An email, invite link, marketing query or
// form field must never be sufficient to obtain a trial.
export function invitedTrialPlan(
  ownerId: string,
  configuration: string | undefined,
) {
  if (!configuration) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(configuration);
  } catch {
    return null;
  }
  const parsed = invitations.safeParse(raw);
  if (!parsed.success) return null;
  const matches = parsed.data.filter(
    (invitation) => invitation.ownerId.toLowerCase() === ownerId.toLowerCase(),
  );
  if (matches.length !== 1) return null;
  return (
    DENTALFLOW_COMMERCIAL_PLANS.find(
      (plan) => plan.code === matches[0].planCode,
    ) ?? null
  );
}
