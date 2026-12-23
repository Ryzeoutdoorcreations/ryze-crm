import "server-only";
/**
 * AI Command Center, phase 1: the verified numbers (David 2026-12-18). Every figure comes from the same code the
 * Reports screens, the leaderboard and the daily brief already use, so the Command Center never disagrees with them:
 * - Sales, sits, close rate: leaderboard.ts (`counted`, carried-over sales included).
 * - Margins: Reports › Profit per job (reports.ts `profitRows`): contract + change orders minus materials, crew pay,
 *   commission and GoodLeap fee; estimates until POs, bills and payouts are final.
 * - Cash: payments on RyzeOS invoices (Jobber history and test customers never count).
 * - Leads at risk: the daily brief's lists (daily-brief.ts `buildBrief`).
 * No AI is called here.
 */
import { db } from "../db";
import { companyTotalsFor, leaderboardFor } from "../leaderboard";
import { profitRows, profitSelect, reportPeriod } from "../reports";
import { buildBrief } from "../daily-brief";
import { getSetting } from "../settings";
import { AZ, snapshotHash, TARGETS, type TargetDef } from "./core";

const DAY = 86_400_000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
export const azDay = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: AZ });

export type Metrics = Awaited<ReturnType<typeof buildMetrics>>;

export async function buildMetrics(now = new Date()) {
  const month = reportPeriod("month", undefined, undefined, now);
  const span = month.span;
  const notTest = { customer: { isTest: false } };
  const ourInvoice = { jobberId: null, ...notTest };
  const in7 = new Date(now.getTime() + 7 * DAY);

  const [totals, reps, collected, owedRows, pipeline, signedJobs, visits7, brief, reviews] = await Promise.all([
    companyTotalsFor(span),
    leaderboardFor(span),
    db.payment.aggregate({ where: { receivedAt: span, invoice: { ...ourInvoice, status: { not: "void" } } }, _sum: { amount: true }, _count: { _all: true } }),
    db.invoice.findMany({ where: { ...ourInvoice, status: { notIn: ["void", "draft"] }, balance: { gt: 0 } }, select: { balance: true, dueAt: true, issuedAt: true } }),
    db.opportunity.aggregate({ where: { ...notTest, jobberRequestId: null, stage: { isWon: false, isLost: false } }, _sum: { value: true }, _count: { _all: true } }),
    // Margins: jobs whose contract was signed this month (cancelled jobs and Jobber history left out).
    db.job.findMany({ where: { jobberId: null, ...notTest, NOT: { stage: { is: { key: "cancelled" } } }, quote: { contract: { status: "signed", depositInAt: span } } }, select: profitSelect }),
    db.visit.findMany({ where: { startAt: { gte: now, lt: in7 }, status: { not: "cancelled" }, job: { jobberId: null, ...notTest } }, select: { jobId: true, job: { select: { contractValue: true } } } }),
    buildBrief(now),
    db.review.findMany({ where: { reviewedAt: { gte: new Date(now.getTime() - 30 * DAY) } }, select: { rating: true } }),
  ]);

  const profit = await profitRows(signedJobs);
  const floorTarget = await db.companyTarget.findUnique({ where: { key_userId: { key: "min_margin", userId: "" } } });
  const floor = floorTarget?.value ?? Number(await getSetting("quotes.minMarginPercent"));
  const priced = profit.filter((p) => p.price > 0);
  const sits = reps.reduce((a, r) => a + r.sits, 0), repSales = reps.reduce((a, r) => a + r.sales, 0);
  const ageOf = (i: { dueAt: Date | null; issuedAt: Date | null }) => { const f = i.dueAt ?? i.issuedAt; return f ? Math.floor((now.getTime() - f.getTime()) / DAY) : 0; };
  const jobs7 = new Map(visits7.filter((v) => v.jobId).map((v) => [v.jobId!, Number(v.job?.contractValue ?? 0)]));
  const priceSum = priced.reduce((a, p) => a + p.price, 0), profitSum = priced.reduce((a, p) => a + p.profit, 0);

  const data = {
    takenAt: now.toISOString(),
    month: month.fromDay?.slice(0, 7) ?? azDay(now).slice(0, 7),
    sales: { revenue: totals.revenue, sales: totals.sales, avgSale: r2(totals.avgSale), sits, repSales, closeRate: pct(repSales, sits) },
    reps: reps.filter((r) => !r.former && !r.id.startsWith("carryover:")).map((r) => ({ id: r.id, name: r.name, sits: r.sits, sales: r.sales, closeRate: r.closeRate, revenue: r.revenue })),
    cash: {
      collected: r2(Number(collected._sum.amount ?? 0)), payments: collected._count._all,
      owed: r2(owedRows.reduce((a, i) => a + Number(i.balance), 0)), invoicesOwed: owedRows.length,
      owed30: r2(owedRows.filter((i) => ageOf(i) >= 30).reduce((a, i) => a + Number(i.balance), 0)),
      owed60: r2(owedRows.filter((i) => ageOf(i) >= 60).reduce((a, i) => a + Number(i.balance), 0)),
    },
    pipeline: { deals: pipeline._count._all, value: r2(Number(pipeline._sum.value ?? 0)) },
    margin: { jobs: priced.length, margin: pct(profitSum, priceSum), floor, floorFromTarget: !!floorTarget, below: priced.filter((p) => p.margin < floor).length,
      estimates: priced.filter((p) => p.notes.length).length },
    installs: { next7Jobs: jobs7.size, next7Value: r2([...jobs7.values()].reduce((a, v) => a + v, 0)) },
    leads: { untouched: brief.untouched.length, cold: brief.cold.length, atRisk: brief.atRisk.length, atRiskValue: r2(brief.atRiskValue) },
    reviews: { count: reviews.length, avg: reviews.length ? Math.round((reviews.reduce((a, r) => a + r.rating, 0) / reviews.length) * 10) / 10 : null, low: reviews.filter((r) => r.rating <= 3).length },
  };
  return data;
}

/** The actual number a target is compared with (company-wide). */
export function actualFor(def: TargetDef, m: Metrics): number {
  switch (def.key) {
    case "revenue_month": return m.sales.revenue;
    case "sales_month": return m.sales.sales;
    case "close_rate": return m.sales.closeRate;
    case "avg_ticket": return m.sales.avgSale;
    case "min_margin": return m.margin.margin;
    case "collected_month": return m.cash.collected;
    case "installs_week": return m.installs.next7Jobs;
    default: return 0;
  }
}

/**
 * Take a snapshot. When the numbers are exactly the same as the last one (same hash), nothing new is stored: the
 * last snapshot's checkedAt moves forward instead. Later phases only send changed snapshots to an AI agent.
 */
export async function takeSnapshot(userId: string | null, now = new Date()) {
  const data = await buildMetrics(now);
  const hash = snapshotHash(data);
  const last = await db.metricSnapshot.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true, hash: true } });
  if (last?.hash === hash) {
    await db.metricSnapshot.update({ where: { id: last.id }, data: { checkedAt: now } });
    return { id: last.id, changed: false, data };
  }
  const row = await db.metricSnapshot.create({ data: { day: azDay(now), hash, data, takenById: userId, createdAt: now, checkedAt: now } });
  return { id: row.id, changed: true, data };
}

/** What the Command Center can't judge yet, shown as "Missing or stale" instead of being guessed. */
export async function missingData(m: Metrics | null, targets: { key: string; userId: string }[]) {
  const out: string[] = [];
  if (!m) out.push("No snapshot yet: tap Refresh numbers.");
  for (const t of TARGETS) if (!targets.some((x) => x.key === t.key && x.userId === "")) out.push(`No target set for "${t.label}".`);
  if (m && m.margin.estimates) out.push(`${m.margin.estimates} of ${m.margin.jobs} jobs sold this month still have estimated costs (POs, crew pay or commission not final), so their margins may move.`);
  if (m && !m.margin.floorFromTarget) out.push(`The margin floor is the quote margin warning (${m.margin.floor}%) until you set a minimum margin target.`);
  out.push("Ad spend for Meta isn't synced yet, so cost per lead isn't here (later phase).");
  out.push("Crew capacity is the weekly target you type; RyzeOS doesn't track planned crew hours yet.");
  return out;
}
