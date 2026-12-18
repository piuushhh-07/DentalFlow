import { Prisma } from "@prisma/client";

import { hasCheckoutTracking } from "@/features/billing/lib/subscription-access";
import { billingReminder } from "@/features/billing/lib/billing-reminder";
import { readSupportReplyNotifications } from "./support-reply-notifications";

type Identity = Readonly<{ clinicId: string; userId: string; role: string }>;

type Database = Pick<
  Prisma.TransactionClient,
  | "$queryRaw"
  | "clinicSubscription"
  | "supportTicketTransition"
  | "supportTicketReply"
  | "billingPayment"
>;

export function notificationCentreEnabled(
  env: Record<string, string | undefined>,
) {
  return env.DENTALFLOW_NOTIFICATION_CENTRE_ENABLED === "true";
}

export async function readNotificationCentre(
  db: Database,
  identity: Identity,
  options: { supportEnabled: boolean; now: Date },
) {
  const { clinicId, userId, role } = identity;
  const ownerScope = {
    clinicId,
    clinic: {
      memberships: {
        some: { userId, role: "OWNER" as const, active: true, revokedAt: null },
      },
    },
  };
  const since = new Date(+options.now - 30 * 86_400_000);
  if (!Number.isFinite(+options.now) || !Number.isFinite(+since)) {
    throw new Error("Invalid notification reporting window.");
  }
  const subscription =
    role === "OWNER"
      ? await db.clinicSubscription.findFirst({
          where: ownerScope,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: {
            status: true,
            providerSubscriptionId: true,
            checkoutExpiresAt: true,
            providerCheckoutAttemptedAt: await hasCheckoutTracking(db),
            trialStartedAt: true,
            trialEndsAt: true,
            currentPeriodEnd: true,
            graceUntil: true,
            cancelAtPeriodEnd: true,
            pendingPlanVersion: { select: { id: true } },
            planVersion: { select: { amountMinor: true, currency: true } },
            payments: {
              where: { status: "SUCCEEDED" },
              take: 1,
              select: { status: true },
            },
          },
        })
      : null;

  const payments =
    role === "OWNER"
      ? await db.billingPayment.findMany({
          where: {
            ...ownerScope,
            status: { in: ["SUCCEEDED", "FAILED"] },
            createdAt: { gte: since, lte: options.now },
          },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 20,
          select: { id: true, status: true, createdAt: true },
        })
      : [];

  let supportAvailable = options.supportEnabled;
  let updates: Array<{
    id: string;
    ticketId: string;
    toStatus: string;
    createdAt: Date;
  }> = [];
  if (supportAvailable) {
    try {
      updates = await db.supportTicketTransition.findMany({
        where: {
          createdAt: { gte: since, lte: options.now },
          ticket: {
            clinicId,
            requesterUserId: userId,
            requester: { active: true, revokedAt: null },
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 20,
        select: {
          id: true,
          ticketId: true,
          toStatus: true,
          createdAt: true,
        },
      });
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== "P2021"
      ) {
        throw error;
      }
      supportAvailable = false;
    }
  }

  let supportRepliesAvailable = supportAvailable;
  let replies: Awaited<ReturnType<typeof readSupportReplyNotifications>> = [];
  if (supportRepliesAvailable) {
    try {
      replies = await readSupportReplyNotifications(
        db,
        identity,
        since,
        options.now,
      );
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== "P2021"
      ) {
        throw error;
      }
      supportRepliesAvailable = false;
    }
  }

  const events = [
    ...payments.map((payment) => ({
      key: "payment:" + payment.id,
      title:
        payment.status === "SUCCEEDED"
          ? "Subscription payment recorded"
          : "Subscription payment failure recorded",
      detail: "Review billing for the current subscription status.",
      section: "billing" as const,
      createdAt: payment.createdAt,
    })),
    ...replies,
    ...updates.map((update) => ({
      key: "support:" + update.id,
      title: "Support ticket status updated",
      detail: update.toStatus.replaceAll("_", " ") + " · " + update.ticketId,
      section: "support" as const,
      ticketId: update.ticketId,
      createdAt: update.createdAt,
    })),
  ]
    .sort((a, b) => +b.createdAt - +a.createdAt || a.key.localeCompare(b.key))
    .slice(0, 30);

  return {
    reminder: subscription ? billingReminder(subscription, options.now) : null,
    events,
    supportAvailable,
    supportRepliesAvailable,
  };
}
