/** Sales rep leaderboard: sits, sales, close rate and revenue for a period (Arizona time). */
import { db } from "./db";

export const PERIODS = { month: "This month", last_month: "Last month", quarter: "This quarter", year: "This year", all: "All time" } as const;
export type Period = keyof typeof PERIODS;

// Arizona is UTC-7 all year (no daylight saving), so midnight there is 07:00 UTC.
const azMidnight = (y: number, m: number, d = 1) => new Date(Date.UTC(y, m, d, 7));

export function periodRange(p: Period, now = new Date()): { from: Date | null; to: Date } {
  const az = new Date(now.getTime() - 7 * 3600_000);
  const y = az.getUTCFullYear(), m = az.getUTCMonth();
  if (p === "month") return { from: azMidnight(y, m), to: now };
  if (p === "last_month") return { from: azMidnight(y, m - 1), to: azMidnight(y, m) };
  if (p === "quarter") return { from: azMidnight(y, m - (m % 3)), to: now };
  if (p === "year") return { from: azMidnight(y, 0), to: now };
  return { from: null, to: now };
}

/**
 * A sale counts while its contract is signed (not voided) and its deal hasn't been moved to Cancelled or Closed Lost,
 * and its project hasn't been moved to Cancelled in production. Moving it there takes it off every total.
 */
const counted = (span: { gte?: Date; lt: Date }) => ({
  status: "signed" as const, signedAt: span,
  opportunity: { stage: { isLost: false }, NOT: { job: { is: { stage: { is: { key: "cancelled" } } } } } },
});

/** Every sale the company signed in the period, whoever owns the deal (owners and office staff included). */
export async function companyTotals(p: Period) {
  const { from, to } = periodRange(p);
  const span = { ...(from ? { gte: from } : {}), lt: to };
  const r = await db.contract.aggregate({ where: counted(span), _sum: { total: true }, _count: { _all: true } });
  const revenue = Math.round(Number(r._sum.total ?? 0) * 100) / 100;
  return { revenue, sales: r._count._all, avgSale: r._count._all ? revenue / r._count._all : 0 };
}

export type RepRow = { id: string; name: string; sits: number; sales: number; closeRate: number; revenue: number; avgSale: number };

/**
 * One row per active sales rep:
 * - sits: their sales appointments in the period that weren't cancelled or a no-show (and have already happened)
 * - sales: contracts signed in the period on deals they own (voided or cancelled sales don't count)
 * - close rate: sales ÷ sits; revenue: the signed contract totals; ranked by revenue.
 */
export async function leaderboard(p: Period): Promise<RepRow[]> {
  const { from, to } = periodRange(p);
  const span = { ...(from ? { gte: from } : {}), lt: to };
  const reps = await db.user.findMany({ where: { active: true, role: { key: "sales_rep" } }, select: { id: true, name: true } });
  const ids = reps.map((r) => r.id);
  const [sits, contracts] = await Promise.all([
    db.appointment.groupBy({ by: ["assignedToId"], _count: { _all: true },
      where: { assignedToId: { in: ids }, type: "sales", status: { notIn: ["cancelled", "no_show"] }, startAt: span } }),
    db.contract.findMany({ where: { ...counted(span), opportunity: { ...counted(span).opportunity, ownerId: { in: ids } } }, select: { total: true, opportunity: { select: { ownerId: true } } } }),
  ]);
  const rows = reps.map((r) => {
    const mine = contracts.filter((c) => c.opportunity?.ownerId === r.id);
    const s = sits.find((x) => x.assignedToId === r.id)?._count._all ?? 0;
    const revenue = Math.round(mine.reduce((a, c) => a + Number(c.total), 0) * 100) / 100;
    return { id: r.id, name: r.name, sits: s, sales: mine.length, closeRate: s ? Math.round((mine.length / s) * 1000) / 10 : 0, revenue, avgSale: mine.length ? revenue / mine.length : 0 };
  });
  return rows.sort((a, b) => b.revenue - a.revenue || b.closeRate - a.closeRate || a.name.localeCompare(b.name));
}
