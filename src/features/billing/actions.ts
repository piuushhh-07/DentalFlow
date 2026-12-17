"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireClinicRole } from "@/features/auth/lib/server-auth";
import { ClinicRole } from "@prisma/client";
import {
  BillingCheckoutConflictError,
  BillingCheckoutUnavailableError,
  BillingTrialUnavailableError,
  BillingPlanUnavailableError,
  BillingSubscriptionAlreadyExistsError,
  BillingSubscriptionNotFoundError,
  cancelClinicSubscriptionAtPeriodEnd,
  scheduleClinicPlanChange,
  BillingPlanChangeUnavailableError,
  BillingPlanChangeAlreadyScheduledError,
  startClinicSubscriptionCheckout,
} from "@/features/billing/lib/billing-repository";

import { prisma } from "@/lib/db/prisma";
import { fetchRazorpaySubscription } from "./lib/razorpay-client";
import { confirmStagingTrial } from "./lib/staging-trial-lookup";
import { reconcileExpiredStagingCheckout } from "./lib/staging-expired-checkout";
import { trialConsentSchema } from "@/features/billing/lib/trial-consent";

const uuidSchema = z.string().uuid();

export type BillingActionResult = Readonly<{
  error?: string;
  success?: string;
}>;

export async function startBillingCheckoutAction(
  clinicIdInput: string,
  planVersionIdInput: string,
  couponCodeInput?: string,
): Promise<BillingActionResult> {
  const clinicId = uuidSchema.safeParse(clinicIdInput);
  const planVersionId = uuidSchema.safeParse(planVersionIdInput);
  if (!clinicId.success || !planVersionId.success) {
    return { error: "Select a valid subscription plan." };
  }

  const membership = await requireClinicRole(
    clinicId.data,
    [ClinicRole.OWNER],
    { allowUnpaid: true, allowSuspended: true },
  );

  try {
    await startClinicSubscriptionCheckout(
      membership.clinicId,
      planVersionId.data,
      undefined,
      couponCodeInput
        ? { code: couponCodeInput, ownerId: membership.userId }
        : undefined,
    );
    revalidatePath(`/clinic/${membership.clinicId}/billing`);
    return {};
  } catch (error) {
    if (error instanceof BillingCheckoutUnavailableError) {
      return {
        error: "Checkout is temporarily unavailable. Please contact support.",
      };
    }
    if (error instanceof BillingPlanUnavailableError) {
      return { error: "This subscription plan is not currently available." };
    }
    if (error instanceof BillingSubscriptionAlreadyExistsError) {
      return {
        error:
          "This clinic already has a current subscription. Manage it below before selecting another plan.",
      };
    }
    if (error instanceof BillingCheckoutConflictError) {
      return {
        error:
          "A subscription change is already being processed. Refresh Billing and try again.",
      };
    }
    console.error("Billing checkout creation failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      error:
        "We couldn't start checkout. No payment status has changed; please try again.",
    };
  }
}

export async function cancelBillingSubscriptionAction(
  clinicIdInput: string,
): Promise<BillingActionResult> {
  const clinicId = uuidSchema.safeParse(clinicIdInput);
  if (!clinicId.success) {
    return { error: "Select a valid clinic and try again." };
  }

  const membership = await requireClinicRole(
    clinicId.data,
    [ClinicRole.OWNER],
    { allowUnpaid: true, allowSuspended: true },
  );

  try {
    const outcome = await cancelClinicSubscriptionAtPeriodEnd(
      membership.clinicId,
    );
    revalidatePath(`/clinic/${membership.clinicId}/billing`);
    revalidatePath(`/clinic/${membership.clinicId}`);
    return {
      success:
        outcome === "cancelled"
          ? "Subscription cancelled. No further renewals are scheduled."
          : "Cancellation requested for the end of this billing period.",
    };
  } catch (error) {
    if (error instanceof BillingSubscriptionNotFoundError) {
      return {
        error: "No cancellable subscription was found for this clinic.",
      };
    }
    if (error instanceof BillingCheckoutConflictError) {
      return {
        error:
          "Cancellation has not been confirmed. Refresh Billing and retry or contact support before the next charge.",
      };
    }
    console.error("Billing subscription cancellation failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return { error: "We couldn't request cancellation. Please try again." };
  }
}

export async function scheduleBillingPlanChangeAction(
  clinicIdInput: string,
  planVersionIdInput: string,
): Promise<BillingActionResult> {
  const clinicId = uuidSchema.safeParse(clinicIdInput);
  const planVersionId = uuidSchema.safeParse(planVersionIdInput);
  if (!clinicId.success || !planVersionId.success)
    return { error: "Select a valid subscription plan." };
  const membership = await requireClinicRole(
    clinicId.data,
    [ClinicRole.OWNER],
    { allowUnpaid: true, allowSuspended: true },
  );
  try {
    const result = await scheduleClinicPlanChange(
      membership.clinicId,
      planVersionId.data,
    );
    revalidatePath(`/clinic/${membership.clinicId}/billing`);
    return {
      success: `Plan change scheduled for ${new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(result.effectiveAt)}. Your current access remains unchanged until then.`,
    };
  } catch (error) {
    if (error instanceof BillingPlanChangeAlreadyScheduledError)
      return { error: "A plan change is already scheduled for this clinic." };
    if (error instanceof BillingPlanChangeUnavailableError)
      return {
        error:
          "This subscription or plan is not eligible for an in-place plan change.",
      };
    console.error("Billing plan change failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      error:
        "We couldn't schedule this plan change. Your current plan remains unchanged.",
    };
  }
}

export async function startBillingTrialAction(
  clinicIdInput: string,
  consentInput: unknown,
  couponCodeInput?: string,
): Promise<BillingActionResult> {
  const clinicId = uuidSchema.safeParse(clinicIdInput);
  const consent = trialConsentSchema.safeParse(consentInput);
  if (!clinicId.success || !consent.success)
    return { error: "Review and accept valid recurring payment terms." };
  const membership = await requireClinicRole(
    clinicId.data,
    [ClinicRole.OWNER],
    { allowUnpaid: true, allowSuspended: true },
  );
  try {
    await startClinicSubscriptionCheckout(
      membership.clinicId,
      consent.data.planVersionId,
      { ownerId: membership.userId, consent: consent.data },
      couponCodeInput
        ? { code: couponCodeInput, ownerId: membership.userId }
        : undefined,
    );
    revalidatePath(`/clinic/${membership.clinicId}/billing`);
    return {};
  } catch (error) {
    if (error instanceof BillingCheckoutUnavailableError) {
      return {
        error: "Checkout is temporarily unavailable. Please contact support.",
      };
    }
    if (error instanceof BillingTrialUnavailableError)
      return {
        error:
          "This trial is unavailable or its terms have expired. Refresh Billing.",
      };
    if (
      error instanceof BillingCheckoutConflictError ||
      error instanceof BillingSubscriptionAlreadyExistsError
    ) {
      return {
        error:
          "A checkout already exists. Resume it or contact support for help.",
      };
    }
    console.error("Billing trial creation failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return {
      error: "We couldn’t start the trial. Refresh billing and try again.",
    };
  }
}

export async function refreshTrialAuthorizationAction(
  clinicIdInput: string,
  mode: "authorization" | "expired" = "authorization",
) {
  const parsed = uuidSchema.safeParse(clinicIdInput);
  if (!parsed.success) return false;
  const membership = await requireClinicRole(parsed.data, [ClinicRole.OWNER], {
    allowUnpaid: true,
    allowSuspended: true,
  });
  try {
    if (mode !== "authorization" && mode !== "expired") return false;
    const check =
      mode === "expired"
        ? reconcileExpiredStagingCheckout
        : confirmStagingTrial;
    const confirmed = await check(
      prisma,
      membership.clinicId,
      membership.userId,
      fetchRazorpaySubscription,
    );
    if (confirmed) revalidatePath(`/clinic/${membership.clinicId}/billing`);
    return confirmed;
  } catch {
    return false;
  }
}
