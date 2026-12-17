import type { PrismaClient } from "@prisma/client";

const DAY = 86_400_000;
const IST_OFFSET = 19_800_000;

type DailyReceipt = {
  day: string;
  count: bigint;
  amountMinor: bigint;
};

export function paymentTrendWindow(asOf: Date) {
  if (!Number.isFinite(+asOf)) throw new Error("Invalid trend date.");
  const end = new Date(
    Math.floor((+asOf + IST_OFFSET) / DAY) * DAY - IST_OFFSET,
  );
  return {
    start: new Date(+end - 60 * DAY),
    currentStart: new Date(+end - 30 * DAY),
    end,
  };
}

export function summarizePaymentTrends(
  rows: readonly DailyReceipt[],
  asOf: Date,
) {
  const window = paymentTrendWindow(asOf);
  const days = Array.from({ length: 60 }, (_, index) => ({
    day: new Date(+window.start + index * DAY + IST_OFFSET)
      .toISOString()
      .slice(0, 10),
    count: BigInt(0),
    amountMinor: BigInt(0),
  }));
  const seen = new Set<string>();
  for (const row of rows) {
    const day = days.find((entry) => entry.day === row.day);
    if (
      !day ||
      seen.has(row.day) ||
      typeof row.count !== "bigint" ||
      typeof row.amountMinor !== "bigint" ||
      row.count <= BigInt(0) ||
      row.amountMinor <= BigInt(0)
    ) {
      throw new Error("Invalid daily receipt aggregate.");
    }
    seen.add(row.day);
    day.count = row.count;
    day.amountMinor = row.amountMinor;
  }
  const total = (period: DailyReceipt[]) =>
    period.reduce(
      (result, day) => ({
        count: result.count + day.count,
        amountMinor: result.amountMinor + day.amountMinor,
      }),
      { count: BigInt(0), amountMinor: BigInt(0) },
    );
  return {
    ...window,
    daily: days.slice(30),
    current: total(days.slice(30)),
    previous: total(days.slice(0, 30)),
  };
}

// Calendar-day bins in India time; exclude today's partial day. The query
// returns only aggregates, not provider, clinic or individual payment IDs.
export async function readPaymentTrends(
  db: Pick<PrismaClient, "$queryRaw">,
  asOf = new Date(),
) {
  const { start, end } = paymentTrendWindow(asOf);
  const rows = await db.$queryRaw<DailyReceipt[]>`
    SELECT to_char("paidAt" AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
           count(*) AS count,
           sum("amountMinor")::bigint AS "amountMinor"
    FROM public.billing_payments
    WHERE status = 'SUCCEEDED'
      AND currency = 'INR'
      AND "amountMinor" > 0
      AND "paidAt" >= ${start}
      AND "paidAt" < ${end}
    GROUP BY 1
    ORDER BY 1
  `;
  return summarizePaymentTrends(rows, asOf);
}
