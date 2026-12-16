import type { Metadata } from "next";
import Link from "next/link";

import { CouponDraftManager } from "@/features/platform-admin/components/coupon-draft-manager";
import { CouponPolicyPreview } from "@/features/platform-admin/components/coupon-policy-preview";
import { PlatformCampaignManager } from "@/features/platform-admin/components/platform-campaign-manager";
import { loadPlatformCampaigns } from "@/features/platform-admin/lib/platform-campaign-loader";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Platform announcements and promotions",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PlatformCampaignsPage() {
  const { campaigns, todayInIndia, now, couponDrafts } =
    await loadPlatformCampaigns();

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-slate-950 text-white">
        <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
          <p className="text-sm font-semibold text-teal-300">
            DentalFlow platform operations
          </p>
          <h1 className="mt-3 text-3xl font-semibold">
            Announcements and promotions
          </h1>
          <nav
            aria-label="Platform navigation"
            className="mt-5 flex flex-wrap gap-4"
          >
            <Link className="py-3 underline" href="/platform-admin">
              Overview
            </Link>
            <Link className="py-3 underline" href="/platform-admin/clinics">
              Clinics
            </Link>
            <Link
              aria-current="page"
              className="py-3 font-semibold"
              href="/platform-admin/campaigns"
            >
              Campaigns
            </Link>
          </nav>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <PlatformCampaignManager
          campaigns={campaigns}
          todayInIndia={todayInIndia}
          now={now}
        />
        <CouponPolicyPreview today={todayInIndia} />
        {couponDrafts !== null && (
          <CouponDraftManager drafts={couponDrafts} today={todayInIndia} />
        )}
      </div>
    </main>
  );
}
