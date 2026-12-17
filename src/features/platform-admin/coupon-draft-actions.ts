"use server";

import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/db/prisma";
import { fetchRazorpayTestOffer } from "@/features/billing/lib/razorpay-client";

import { couponDraftOperatorIds } from "./lib/coupon-draft-authorization";
import {
  activateCouponDraft,
  createCouponDraft,
  retireCouponDraft,
} from "./lib/coupon-drafts";
import { requirePlatformAdmin } from "./lib/server-auth";

export type CouponDraftActionState = { message: string; ok: boolean };

function integer(value: FormDataEntryValue | null) {
  return typeof value === "string" && /^\d{1,5}$/.test(value)
    ? Number(value)
    : NaN;
}

function indiaDay(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return NaN;
  const timestamp = Date.parse(value + "T00:00:00+05:30");
  return Number.isFinite(timestamp) &&
    new Date(timestamp + 19_800_000).toISOString().slice(0, 10) === value
    ? timestamp
    : NaN;
}

export async function saveCouponDraftAction(
  _previous: CouponDraftActionState,
  formData: FormData,
): Promise<CouponDraftActionState> {
  void _previous;
  const operatorIds = couponDraftOperatorIds(process.env);
  const actor = await requirePlatformAdmin(
    "MANAGE_PLATFORM_CAMPAIGNS",
    operatorIds,
  );
  if (formData.get("confirmed") !== "true") {
    return {
      ok: false,
      message: "Confirm that this is a non-redeemable draft.",
    };
  }
  try {
    const result = await prisma.$transaction((transaction) =>
      createCouponDraft(transaction, actor.userId, {
        code: formData.get("code"),
        planCodes: formData.getAll("planCodes"),
        percent: integer(formData.get("percent")),
        startsAt: indiaDay(formData.get("startsOn")),
        endsAt: indiaDay(formData.get("endsOn")) + 86_400_000,
        maxRedemptions: integer(formData.get("maxRedemptions")),
        firstSubscriptionOnly: formData.get("firstOnly") === "true",
      }),
    );
    if (result === "created") {
      revalidatePath("/platform-admin/campaigns");
      return { ok: true, message: "Non-redeemable coupon draft saved." };
    }
    return {
      ok: false,
      message:
        result === "duplicate"
          ? "This code has already been used for a draft."
          : "Draft rejected. Check the rules and your operator access.",
    };
  } catch {
    return {
      ok: false,
      message: "Could not save the draft. Refresh and retry.",
    };
  }
}

export async function retireCouponDraftAction(
  _previous: CouponDraftActionState,
  formData: FormData,
): Promise<CouponDraftActionState> {
  void _previous;
  const operatorIds = couponDraftOperatorIds(process.env);
  const actor = await requirePlatformAdmin(
    "MANAGE_PLATFORM_CAMPAIGNS",
    operatorIds,
  );
  try {
    const result = await prisma.$transaction((transaction) =>
      retireCouponDraft(transaction, actor.userId, {
        code: formData.get("code"),
        expectedVersion: integer(formData.get("expectedVersion")),
        confirmed: formData.get("confirmed") === "true",
      }),
    );
    if (result === "retired") {
      revalidatePath("/platform-admin/campaigns");
      return {
        ok: true,
        message:
          "Coupon retired for new checkouts. Existing terms are preserved.",
      };
    }
    if (result === "pending-redemptions") {
      return {
        ok: false,
        message: "Resolve pending coupon checkouts before retiring this code.",
      };
    }
    return { ok: false, message: "Retirement rejected. Refresh and confirm." };
  } catch {
    return {
      ok: false,
      message: "Could not retire the draft. Refresh and retry.",
    };
  }
}

export async function activateCouponDraftAction(
  _previous: CouponDraftActionState,
  formData: FormData,
): Promise<CouponDraftActionState> {
  void _previous;
  const operatorIds = couponDraftOperatorIds(process.env);
  const actor = await requirePlatformAdmin(
    "MANAGE_PLATFORM_CAMPAIGNS",
    operatorIds,
  );
  const code = formData.get("code");
  const providerOfferId =
    typeof formData.get("providerOfferId") === "string"
      ? String(formData.get("providerOfferId")).trim()
      : "";
  if (
    formData.get("confirmed") !== "true" ||
    typeof code !== "string" ||
    !/^offer_[A-Za-z0-9]+$/.test(providerOfferId)
  ) {
    return {
      ok: false,
      message: "Confirm activation and provide a Test Mode offer ID.",
    };
  }

  try {
    const draft = await prisma.platformCouponDraft.findFirst({
      where: { code: code.trim().toUpperCase(), state: "DRAFT" },
      orderBy: { version: "desc" },
      select: { percent: true, endsAt: true },
    });
    if (!draft || draft.endsAt <= new Date()) {
      return { ok: false, message: "The draft is missing or expired." };
    }
    const providerOffer = await fetchRazorpayTestOffer(providerOfferId);
    if (
      providerOffer.percentage == null ||
      Number(providerOffer.percentage) !== draft.percent
    ) {
      return {
        ok: false,
        message: "The provider offer does not match the draft discount.",
      };
    }
    const result = await prisma.$transaction((transaction) =>
      activateCouponDraft(transaction, actor.userId, {
        code,
        providerOfferId,
        confirmed: true,
      }),
    );
    if (result === "activated") {
      revalidatePath("/platform-admin/campaigns");
      return {
        ok: true,
        message: "Test coupon activated; live checkout remains disabled.",
      };
    }
    return { ok: false, message: "Activation rejected. Refresh and retry." };
  } catch {
    return {
      ok: false,
      message: "Could not verify the provider offer. No coupon was activated.",
    };
  }
}
