import "server-only";
/**
 * Apex 6 AM briefing content (Apex manual v1.0, 13 items) as verified numbers. Shown on Command Center › Apex for the Owner.
 * Every figure reuses existing RyzeOS math (leaderboard `counted`, company targets, daily brief, Apex scorecard).
 * Items RyzeOS can't support yet say so ("Missing") instead of guessing. Delivery by push / email / voice is not on yet.
 */
import { db } from "../db";
import { companyTotalsFor, leaderboardFor } from "../leaderboard";
import { azMidnight, addDays } from "../day-map";
import { liveScorecards, type RepCard } from "./snapshot";
import { CLOSE_RATE_ALERT, CLOSE_RATE_ESCALATE, discountFrequencyFlag, MIN_SALES, MIN_SITS, PUNCTUALITY_ALERT, TICKET_ALERT } from "./score";
import { companyTargetFor } from "../command-center/targets";
import { carterShadow } from "../carter/shadow";

const AZ = "America/Phoenix";
const DAY = 86_400_000;
/** Apex manual: weekly pace is compared against $200,000 unless a monthly revenue target is set in Command Center › Targets. */
export const DEFAULT_MONTH_GOAL = 200_000;
export const MILESTONES = [150_000, 200_000, 250_000, 300_000, 350_000];

export type Exception = { rep: string; repId: string; rule: string; fact: string; severity: "critical" | "warning" };

export function exceptionsFor(cards: RepCard[]): Exception[] {
  const out: Exception[] = [];
  for (const c of cards) {
    const i = c.inputs;
    const cr = c.card.closeRate;
    if (i.sits >= MIN_SITS && cr < CLOSE_RATE_ALERT)
      out.push({ rep: c.name, repId: c.id, rule: "Close rate", severity: cr < CLOSE_RATE_ESCALATE ? "critical" : "warning",
        fact: `${i.won} won ÷ ${i.scheduled} scheduled = ${cr.toFixed(1)}% (rolling 30 days, ${i.sits} sits)${cr < CLOSE_RATE_ESCALATE ? ", below 20%" : ""}` });
    if (i.sales >= MIN_SALES && i.avgTicket < TICKET_ALERT)
      out.push({ rep: c.name, repId: c.id, rule: "Average ticket", severity: "warning", fact: `$${Math.round(i.revenue).toLocaleString()} ÷ ${i.sales} sales = $${Math.round(i.avgTicket).toLocaleString()}` });
    if (discountFrequencyFlag(c.discount.sold, c.discount.repDiscounted))
      out.push({ rep: c.name, repId: c.id, rule: "Discount frequency", severity: "warning", fact: `Rep-authorized discounts on ${c.discount.repDiscounted} of ${c.discount.sold} sold jobs` });
    const p = i.punctuality;
    if (p.required && p.done / p.required < PUNCTUALITY_ALERT)
      out.push({ rep: c.name, repId: c.id, rule: "Punctuality", severity: "warning", fact: `${p.done} of ${p.required} on time (${Math.round((p.done / p.required) * 100)}%)` });
    const o = i.onMyWay;
    if (o.required && o.required - o.done >= 2)
      out.push({ rep: c.name, repId: c.id, rule: "On My Way", severity: "critical", fact: `${o.required - o.done} appointments without On my way before the start (rolling 30 days)` });
    const d = i.debrief;
    if (d.required && d.done < d.required) out.push({ rep: c.name, repId: c.id, rule: "Debrief", severity: "warning", fact: `${d.required - d.done} of ${d.required} debriefs late or missing` });
    const m = i.mod;
    if (m.required && m.done < m.required) out.push({ rep: c.name, repId: c.id, rule: "MOD", severity: "warning", fact: `${m.required - m.done} of ${m.required} required MOD calls missing` });
    const f = i.followUp;
    if (f.required && f.done < f.required) out.push({ rep: c.name, repId: c.id, rule: "Follow-up", severity: "warning", fact: `${f.done} of ${f.required} follow-ups verified on time` });
  }
  return out;
}

export async function buildBriefing(now = new Date()) {
  const today = now.toLocaleDateString("en-CA", { timeZone: AZ });
  const yStart = azMidnight(addDays(today, -1)), tStart = azMidnight(today), tEnd = azMidnight(addDays(today, 1));
  const [y, m] = today.split("-").map(Number);
  const monthStart = new Date(Date.UTC(y, m - 1, 1, 7));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const daysDone = Math.floor((tStart.getTime() - monthStart.getTime()) / DAY); // completed calendar days

  const [yTotals, yBoard, mtd, target, todayAppts, open, overdue, cards, monthBoard, shadow] = await Promise.all([
    companyTotalsFor({ gte: yStart, lt: tStart }),
    leaderboardFor({ gte: yStart, lt: tStart }),
    companyTotalsFor({ gte: monthStart, lt: now }),
    companyTargetFor("revenue_month", now),
    db.appointment.count({ where: { type: "sales", status: { notIn: ["cancelled", "no_show"] }, startAt: { gte: tStart, lt: tEnd }, customer: { isTest: false } } }),
    db.quote.aggregate({ where: { status: { in: ["sent", "viewed", "changes_requested"] }, customer: { isTest: false }, jobberId: null }, _sum: { total: true }, _count: { _all: true } }),
    db.task.count({ where: { completedAt: null, dueAt: { lt: now }, customer: { isTest: false }, OR: [{ followUp: { not: null } }, { title: { startsWith: "Follow up with" } }] } }),
    liveScorecards(now),
    leaderboardFor({ gte: monthStart, lt: now }),
    carterShadow(now),
  ]);
  const ySits = yBoard.reduce((a, r) => a + r.sits, 0), ySales = yBoard.reduce((a, r) => a + r.sales, 0);
  const goal = target ?? DEFAULT_MONTH_GOAL;
  const mtdNoToday = await companyTotalsFor({ gte: monthStart, lt: tStart });
  const projection = daysDone > 0 ? (mtdNoToday.revenue / daysDone) * daysInMonth : null;
  const remaining = Math.max(0, goal - mtd.revenue);
  const daysLeft = daysInMonth - daysDone;
  const exceptions = exceptionsFor(cards);
  const disc = cards.reduce((a, c) => ({ sold: a.sold + c.discount.sold, rep: a.rep + c.discount.repDiscounted, mgr: a.mgr + c.discount.managerApproved, dollars: a.dollars + c.discount.dollars }), { sold: 0, rep: 0, mgr: 0, dollars: 0 });
  const mod = cards.reduce((a, c) => ({ done: a.done + c.inputs.mod.done, req: a.req + (c.inputs.mod.required ?? 0) }), { done: 0, req: 0 });
  const achievements = monthBoard.filter((r) => !r.former).flatMap((r) => { const hit = MILESTONES.filter((t) => r.revenue >= t); return hit.length ? [{ rep: r.name, milestone: hit[hit.length - 1], revenue: r.revenue }] : []; });

  return {
    asOf: now, goal, goalFromTarget: target != null,
    yesterday: { revenue: yTotals.revenue, sales: yTotals.sales, sits: ySits, closeRate: ySits ? Math.round((ySales / ySits) * 1000) / 10 : 0 },
    month: { revenue: mtd.revenue, sales: mtd.sales, projection: projection == null ? null : Math.round(projection), insufficient: daysDone < 7, daysDone, daysLeft,
      gap: Math.round(goal - (projection ?? 0)), remaining: Math.round(remaining), perDay: daysLeft > 0 ? Math.round(remaining / daysLeft) : remaining },
    cards, todayAppts, open: { count: open._count._all, value: Math.round(Number(open._sum.total ?? 0)) }, overdue,
    discounts: disc, mod, exceptions, achievements,
    carter: shadow.summary,
  };
}
