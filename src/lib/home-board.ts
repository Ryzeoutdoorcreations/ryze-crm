/**
 * The numbers on the home page scoreboard (David 2026-12-22). They use the same rules as the leaderboard and Reports, so
 * they always agree: a sale counts when its deposit comes in, Jobber history and test customers never count.
 */
import "server-only";
import { db } from "./db";
import { can, type PermissionMap } from "./permissions";
import { companyTotalsFor, leaderboardFor } from "./leaderboard";
import { collectedIn, owedNow, realOpp } from "./reports";
import { getSetting } from "./settings";
import { usd } from "./format";
import { addDays, azMidnight, ymd } from "./day-map";
import { boardFor, boardSpans, canSetGoal, changeNote, pointsNote, rate, type BoardPeriod, type Note } from "./home-board-core";

type Session = { user: { id: string; role: { key: string; name: string } }; perms: PermissionMap };
type Span = { gte: Date; lt: Date };
export type BoardTile = { label: string; value: string; note: Note; href: string | null };
export type Board = {
  period: BoardPeriod;
  main: { label: string; value: string; note: Note; href: string | null };
  /** Company board, month only: null = no goal set */
  goal: { amount: number; percent: number } | null; canSetGoal: boolean;
  /** Rep board: the company's sales under their own */
  company: string | null;
  tiles: BoardTile[];
};

/** Every sale, and every sales appointment that ran, company-wide. */
async function companySales(span: Span) {
  const [t, sits] = await Promise.all([companyTotalsFor(span),
    db.appointment.count({ where: { type: "sales", status: { notIn: ["cancelled", "no_show"] }, startAt: span, customer: { isTest: false } } })]);
  return { ...t, closeRate: rate(t.sales, sits + t.carriedSits) };
}

const percent = (r: number | null) => (r === null ? "–" : `${Math.round(r)}%`);
const jobs = (n: number) => `${n} ${n === 1 ? "job" : "jobs"} sold`;

/** This person's scoreboard for a period; null when their role doesn't have one. */
export async function homeBoard(s: Session, period: BoardPeriod, now = new Date()): Promise<Board | null> {
  const kind = boardFor(s.user.role);
  if (!kind) return null;
  const { span, prev, vs } = boardSpans(period, now);
  const link = (ok: boolean, href: string) => (ok ? href : null);

  if (kind === "rep") {
    const mine = async (sp: Span) => (await leaderboardFor(sp)).find((r) => r.id === s.user.id) ?? { sales: 0, sits: 0, revenue: 0 };
    const [me, before, company] = await Promise.all([mine(span), prev ? mine(prev) : null, companyTotalsFor(span)]);
    const board = link(can(s.perms, "sales_performance"), "/leaderboard");
    return { period, goal: null, canSetGoal: false, company: usd(company.revenue),
      main: { label: "My revenue", value: usd(me.revenue), note: { text: jobs(me.sales), tone: "plain" }, href: board },
      tiles: [
        { label: "My close rate", value: percent(rate(me.sales, me.sits)), note: before ? pointsNote(rate(me.sales, me.sits), rate(before.sales, before.sits), vs) : null, href: board },
        { label: "Leads ran", value: String(me.sits), note: { text: `${me.sales} sold`, tone: "plain" }, href: board },
      ] };
  }

  const leads = { ...realOpp, createdAt: span };
  const [sold, soldBefore, collected, collectedBefore, owed, newLeads, booked, goal] = await Promise.all([
    companySales(span), prev ? companySales(prev) : null, collectedIn(span), prev ? collectedIn(prev) : null, owedNow(),
    db.opportunity.count({ where: leads }),
    db.opportunity.count({ where: { ...leads, appointments: { some: { type: "sales", status: { not: "cancelled" } } } } }),
    getSetting("sales.monthlyGoal"),
  ]);
  const late = owed.filter((i) => i.daysLate > 0).length;
  const money = link(can(s.perms, "reports_money"), "/reports?tab=money"), sales = link(can(s.perms, "reports"), "/reports?tab=sales");
  return { period, company: null, canSetGoal: canSetGoal(s.user.role),
    main: { label: "Sold", value: usd(sold.revenue), note: { text: jobs(sold.sales), tone: "plain" }, href: sales },
    goal: period === "month" && goal > 0 ? { amount: goal, percent: Math.round((sold.revenue / goal) * 100) } : null,
    tiles: [
      { label: "Collected", value: usd(collected), note: changeNote(collected, collectedBefore, vs), href: money },
      { label: "Still owed", value: usd(owed.reduce((a, i) => a + i.balance, 0)), note: late ? { text: `${late} ${late === 1 ? "invoice" : "invoices"} past due`, tone: "bad" } : { text: "Nothing past due", tone: "good" }, href: money },
      { label: "New leads", value: String(newLeads), note: { text: `${booked} booked`, tone: "plain" }, href: link(can(s.perms, "leads"), "/new-leads") },
      { label: "Close rate", value: percent(sold.closeRate), note: soldBefore ? pointsNote(sold.closeRate, soldBefore.closeRate, vs) : null, href: sales },
    ] };
}

export type Approval = { key: string; what: string; who: string; href: string };
/** Crews on jobs today, and everything waiting on a manager's yes that this person can open. Company scoreboard only. */
export async function homeWatch(s: Session, now = new Date()) {
  if (boardFor(s.user.role) !== "company") return null;
  const today = ymd(now), from = azMidnight(today), to = azMidnight(addDays(today, 1));
  const real = { customer: { isTest: false } };
  const quote = { select: { id: true, number: true, customer: { select: { displayName: true } } } } as const;
  const [visits, discounts, offers, waivers, invoices] = await Promise.all([
    db.visit.findMany({ where: { startAt: { lt: to }, OR: [{ endAt: { gt: from } }, { endAt: null, startAt: { gte: from } }], assignments: { some: {} }, job: { ...real, stage: { isLost: false } } },
      select: { jobId: true, completedAt: true, assignments: { select: { crewMemberId: true } } } }),
    can(s.perms, "quotes") ? db.quote.findMany({ where: { ...real, discountStatus: "pending" }, ...quote }) : [],
    can(s.perms, "quotes") ? db.quote.findMany({ where: { ...real, incentiveStatus: "pending" }, ...quote }) : [],
    can(s.perms, "contracts") ? db.contract.findMany({ where: { ...real, status: { not: "void" }, depositWaiver: "pending" }, select: { id: true, number: true, customer: { select: { displayName: true } } } }) : [],
    can(s.perms, "commissions") ? db.subInvoice.findMany({ where: { status: "submitted", job: real }, select: { id: true, jobId: true, crewMemberId: true, crewMember: { select: { name: true } }, job: { select: { number: true } } } }) : [],
  ]);
  // A sub's invoice is answered once their payout for that job is finalized.
  const paid = invoices.length ? await db.payout.findMany({ where: { kind: "sub", jobId: { in: invoices.map((i) => i.jobId) } }, select: { jobId: true, crewMemberId: true } }) : [];
  const open = invoices.filter((i) => !paid.some((p) => p.jobId === i.jobId && p.crewMemberId === i.crewMemberId));
  const approvals: Approval[] = [
    ...discounts.map((q) => ({ key: `d${q.id}`, what: "Discount", who: `${q.customer.displayName}, quote #${q.number}`, href: `/quotes/${q.id}` })),
    ...offers.map((q) => ({ key: `o${q.id}`, what: "Savings offer", who: `${q.customer.displayName}, quote #${q.number}`, href: `/quotes/${q.id}` })),
    ...waivers.map((c) => ({ key: `w${c.id}`, what: "Skip the deposit", who: `${c.customer.displayName}, contract #${c.number}`, href: `/contracts/${c.id}` })),
    ...open.map((i) => ({ key: `s${i.id}`, what: "Sub invoice", who: `${i.crewMember.name}, job #${i.job.number}`, href: "/payouts" })),
  ];
  const jobIds = new Set(visits.map((v) => v.jobId)), left = new Set(visits.filter((v) => !v.completedAt).map((v) => v.jobId));
  return { crews: new Set(visits.flatMap((v) => v.assignments.map((a) => a.crewMemberId))).size, jobs: jobIds.size, finished: jobIds.size - left.size,
    crewsHref: can(s.perms, "production") ? "/production/calendar" : null, approvals };
}
