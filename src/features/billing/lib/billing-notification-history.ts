import { Prisma, type BillingNotificationStatus } from "@prisma/client";

export const notificationStatuses = [
  "PENDING",
  "PROCESSING",
  "SENT",
  "RETRY",
  "UNCERTAIN",
  "DEAD",
  "SKIPPED",
] as const;

export type NotificationFilter = "ALL" | BillingNotificationStatus;

export const notificationLabels: Record<BillingNotificationStatus, string> = {
  PENDING: "Pending",
  PROCESSING: "Processing",
  SENT: "Provider accepted",
  RETRY: "Retry scheduled",
  UNCERTAIN: "Needs review",
  DEAD: "Failed",
  SKIPPED: "Skipped",
};

const categories: Record<string, string> = {
  FIRST_CHARGE: "Upcoming AutoPay charge",
  RENEWAL: "Renewal reminder",
  TRIAL_END: "Trial expiry",
  TRIAL_END_24H: "Trial final day",
  FIRST_CHARGE_24H: "AutoPay trial final day",
  TRIAL_WELCOME: "Trial welcome",
  TRIAL_EXPIRED: "Trial ended",
  RECOVERY: "Payment recovery",
  CANCELLATION: "Scheduled cancellation",
  CANCELLED: "Cancellation recorded",
  PAYMENT_SUCCEEDED: "Payment recorded",
  PAYMENT_FAILED: "Payment failed",
};

export function notificationCategory(key: string) {
  const parts = key.split(":");
  return parts[0] === "billing-v1" &&
    Object.prototype.hasOwnProperty.call(categories, parts[3])
    ? categories[parts[3]]
    : "Billing notification";
}

export function notificationFilter(value: unknown): NotificationFilter {
  return notificationStatuses.find((status) => status === value) ?? "ALL";
}

const PAGE_SIZE = 20;

export async function getBillingNotificationHistory(
  db: Pick<Prisma.TransactionClient, "billingNotificationDelivery">,
  clinicId: string,
  userId: string,
  filter: NotificationFilter,
  page: number,
) {
  const scope = {
    clinicId,
    recipientUserId: userId,
    recipient: { role: "OWNER" as const, active: true, revokedAt: null },
  };
  try {
    const groups = await db.billingNotificationDelivery.groupBy({
      by: ["status"],
      where: scope,
      _count: { _all: true },
    });
    const counts = Object.fromEntries(
      notificationStatuses.map((status) => [
        status,
        groups.find((group) => group.status === status)?._count._all ?? 0,
      ]),
    ) as Record<BillingNotificationStatus, number>;
    const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
    const count = filter === "ALL" ? total : counts[filter];
    const pageCount = Math.max(1, Math.ceil(count / PAGE_SIZE));
    const currentPage = Math.min(Math.max(1, page), pageCount);
    const rows = await db.billingNotificationDelivery.findMany({
      where: { ...scope, ...(filter === "ALL" ? {} : { status: filter }) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (currentPage - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        intentKey: true,
        status: true,
        attemptCount: true,
        createdAt: true,
        updatedAt: true,
        sentAt: true,
        nextAttemptAt: true,
      },
    });
    const records = rows.map(({ intentKey, ...row }) => ({
      ...row,
      category: notificationCategory(intentKey),
    }));
    return {
      available: true as const,
      counts,
      total,
      count,
      pageCount,
      currentPage,
      records,
    };
  } catch (error) {
    // The additive migration may not yet be installed on a hosted target.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2021"
    ) {
      return { available: false as const };
    }
    throw error;
  }
}
