import "server-only";

import { readClinicFeatureFlagStates } from "@/features/feature-flags/lib/clinic-feature-flags";
import { prisma } from "@/lib/db/prisma";

import { readActivePlatformCampaigns } from "../lib/platform-campaigns";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});

export async function ClinicCampaigns({
  clinicId,
}: Readonly<{ clinicId: string }>) {
  if (process.env.DENTALFLOW_CLINIC_FEATURE_FLAGS_ENABLED !== "true") {
    return null;
  }
  const featureFlags = await readClinicFeatureFlagStates(prisma, clinicId);
  if (!featureFlags.PLATFORM_CAMPAIGNS.enabled) return null;

  const campaigns = await readActivePlatformCampaigns(prisma);
  if (campaigns.length === 0) return null;

  return (
    <section
      aria-label="DentalFlow announcements and promotions"
      className="mt-6 grid gap-3"
    >
      {campaigns.map((campaign) => (
        <article
          className="rounded-2xl border border-teal-200 bg-teal-50 p-5"
          key={campaign.campaignId}
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
            {campaign.kind === "PROMOTION"
              ? "DentalFlow promotion"
              : "DentalFlow announcement"}
          </p>
          <h2 className="mt-1 text-base font-semibold text-slate-950">
            {campaign.title}
          </h2>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
            {campaign.body}
          </p>
          <p className="mt-2 text-xs text-slate-600">
            Available until {dateFormat.format(campaign.endsAt)}
          </p>
        </article>
      ))}
    </section>
  );
}
