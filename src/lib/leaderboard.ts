/** Sales rep leaderboard: sits, sales, close rate and revenue for a period (Arizona time). */
import { db } from "./db";
import { APP_REVIEW_EMAIL } from "./app-review";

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

export type Span = { gte?: Date; lt: Date };
export const spanOf = (p: Period): Span => { const { from, to } = periodRange(p); return { ...(from ? { gte: from } : {}), lt: to }; };

/**
 * A sale counts from the moment its deposit comes in (David 2026-12-20; before that it counted at signing):
 * Contract.depositInAt, set when the deposit is paid, waived, or not needed. It counts while its contract is signed (not voided) and its deal hasn't been moved to Cancelled or Closed Lost,
 * and its project hasn't been moved to Cancelled in production. Moving it there takes it off every total.
 * Test customers never count. Used by the leaderboard and every report, so they always agree.
 */
export const counted = (span: Span) => ({
  status: "signed" as const, depositInAt: span, customer: { isTest: false },
  opportunity: { stage: { isLost: false }, NOT: { job: { is: { stage: { is: { key: "cancelled" } } } } } },
});

/** Sales carried over from the old commission app that fall in the period. */
export const carryover = (span: Span) => db.salesCarryover.findMany({ where: { soldOn: span } });

/** Every sale the company signed in the period, whoever owns the deal (owners and office staff included), plus carried-over sales. */
export const companyTotals = (p: Period) => companyTotalsFor(spanOf(p));
export async function companyTotalsFor(span: Span) {
  const [r, old] = await Promise.all([db.contract.aggregate({ where: counted(span), _sum: { total: true }, _count: { _all: true } }), carryover(span)]);
  const revenue = Math.round((Number(r._sum.total ?? 0) + old.reduce((a, c) => a + Number(c.revenue), 0)) * 100) / 100;
  const sales = r._count._all + old.reduce((a, c) => a + c.sales, 0);
  return { revenue, sales, avgSale: sales ? revenue / sales : 0, carriedSits: old.reduce((a, c) => a + c.sits, 0) };
}

export type RepRow = { id: string; name: string; sits: number; sales: number; closeRate: number; revenue: number; avgSale: number;
  /** Their login was deleted or turned off. They only have a row when they sold or sat in the period. */
  former: boolean };

/** Name for lists where a rep who's gone should be marked. */
export const repLabel = (r: Pick<RepRow, "name" | "former">) => (r.former ? `${r.name} (former rep)` : r.name);

/**
 * Who counts as a sales rep: the Sales Rep role, plus an Owner who runs leads (carried-over sales or a sales appointment
 * of their own, ever; David, 2026-12-23). Other owners don't. Used by the leaderboard and Command Center › Targets.
 */
export async function sellersWhere() {
  const oldEver = await db.salesCarryover.findMany({ where: { onBoard: true }, distinct: ["repName"], select: { repName: true } });
  const sells = { OR: [...oldEver.map((c) => ({ name: { equals: c.repName, mode: "insensitive" as const } })), { appointments: { some: { type: "sales", customer: { isTest: false } } } }] };
  return [{ role: { key: "sales_rep" } }, { role: { key: "owner" }, ...sells }];
}
/** Everyone with a login today who counts as a sales rep, by name. */
export const activeSellers = async () => db.user.findMany({ where: { active: true, deletedAt: null, email: { not: APP_REVIEW_EMAIL }, OR: await sellersWhere() }, select: { id: true, name: true }, orderBy: { name: "asc" } });

/**
 * One row per active sales rep, and per Owner who runs leads. Someone whose login was deleted or turned off keeps their row
 * for any period they sold or sat in, so their revenue still shows (David 2026-12-23):
 * - sits: their sales appointments in the period that weren't cancelled or a no-show (and have already happened)
 * - sales: contracts whose deposit came in during the period, on deals they own (voided or cancelled sales don't count)
 * - close rate: sales ÷ sits; revenue: the signed contract totals; ranked by revenue.
 */
export const leaderboard = (p: Period) => leaderboardFor(spanOf(p));
export async function leaderboardFor(span: Span): Promise<RepRow[]> {
  // A sit is an appointment that already happened, so a date range reaching into the future stops at now.
  const sitSpan = { ...span, lt: new Date(Math.min(span.lt.getTime(), Date.now())) };
  const [oldAll, sellers] = await Promise.all([carryover(span), sellersWhere()]);
  const old = oldAll.filter((c) => c.onBoard);
  const oldNames = [...new Set(old.map((c) => c.repName))];
  // Everyone who counts as a rep has a row in every period, plus anyone with carried-over sales in this one.
  const reps = await db.user.findMany({ where: { email: { not: APP_REVIEW_EMAIL }, OR: [...sellers, ...oldNames.map((n) => ({ name: { equals: n, mode: "insensitive" as const } }))] }, select: { id: true, name: true, active: true, deletedAt: true } });
  const key = (n: string) => n.trim().toLowerCase();
  const former = (r: { active: boolean; deletedAt: Date | null }) => !r.active || !!r.deletedAt;
  // Same name twice (deleted, then added again): carried-over sales go to the current login, so it's put in the map last.
  const userOf = new Map([...reps].sort((a, b) => Number(former(b)) - Number(former(a))).map((r) => [key(r.name), r]));
  // Carried-over reps without a RyzeOS login yet still show, under their name.
  for (const n of oldNames) if (!userOf.has(key(n))) { const u = { id: `carryover:${key(n)}`, name: n, active: true, deletedAt: null }; reps.push(u); userOf.set(key(n), u); }
  const ids = reps.map((r) => r.id);
  const [sits, contracts] = await Promise.all([
    db.appointment.groupBy({ by: ["assignedToId"], _count: { _all: true },
      where: { assignedToId: { in: ids }, type: "sales", status: { notIn: ["cancelled", "no_show"] }, startAt: sitSpan, customer: { isTest: false } } }),
    db.contract.findMany({ where: { ...counted(span), opportunity: { ...counted(span).opportunity, ownerId: { in: ids } } }, select: { total: true, opportunity: { select: { ownerId: true } } } }),
  ]);
  const rows = reps.map((r) => {
    const mine = contracts.filter((c) => c.opportunity?.ownerId === r.id);
    const carried = old.filter((c) => userOf.get(key(c.repName))?.id === r.id);
    const s = (sits.find((x) => x.assignedToId === r.id)?._count._all ?? 0) + carried.reduce((a, c) => a + c.sits, 0);
    const sales = mine.length + carried.reduce((a, c) => a + c.sales, 0);
    const revenue = Math.round((mine.reduce((a, c) => a + Number(c.total), 0) + carried.reduce((a, c) => a + Number(c.revenue), 0)) * 100) / 100;
    return { id: r.id, name: r.name, sits: s, sales, closeRate: s ? Math.round((sales / s) * 1000) / 10 : 0, revenue, avgSale: sales ? revenue / sales : 0, former: former(r) };
  });
  return rows.filter((r) => !r.former || r.sales || r.sits).sort((a, b) => b.revenue - a.revenue || b.closeRate - a.closeRate || a.name.localeCompare(b.name));
}
