import "server-only";
/**
 * Onyx's money answers (David 2026-12-15: "I want to ask the revenue and Onyx tell me"). One lookup for any date range:
 * the dollar value of installs on the schedule, what was sold, collected and invoiced, jobs finished, and today's open
 * pipeline and money still owed. Each part is only worked out when this person's role can see that money on a screen,
 * and Sales Reps (own-records-only roles) only ever get their own customers' numbers. Costs are never read here.
 *
 * Definitions match Reports and the leaderboard so the numbers agree:
 * - Sold = contracts signed in the range, full contract total, voided/cancelled/lost sales dropped (leaderboard `counted`).
 * - Collected = payments received in the range on RyzeOS invoices; invoiced = invoices sent in the range (not drafts or void).
 *   Jobber-imported invoices are history and never count.
 * - Installs = jobs with a crew visit in the range (each job once, its contract value), plus jobs whose contract install
 *   date is in the range but have no crew visit booked yet.
 */
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { can } from "../permissions";
import { contractScope, invoiceScope, jobScope, opportunityScope } from "../scope";
import { addDays, azMidnight } from "../day-map";
import { carryover, counted, type Span } from "../leaderboard";
import type { AiSession } from "./tools";

const TZ = "America/Phoenix";
const r2 = (n: number) => Math.round(n * 100) / 100;
const day = (d: Date | null | undefined) => (d ? d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" }) : null);
const contains = (q: string) => ({ contains: q, mode: "insensitive" as const });
const LIST = 25;

export const REVENUE_PARTS = ["installs", "sold", "collected", "invoiced", "finished", "pipeline", "owed"] as const;
export type RevenuePart = (typeof REVENUE_PARTS)[number];

/** Which money parts this person's role may see (same as the screens that show it). */
export function revenuePartsFor(s: AiSession): RevenuePart[] {
  const p = s.perms;
  const jobs = can(p, "production") || can(p, "financials");
  const sales = can(p, "pipeline") || can(p, "dashboard") || can(p, "reports_money") || can(p, "sales_performance");
  const money = can(p, "financials") || can(p, "reports_money");
  const parts: RevenuePart[] = [];
  if (jobs) parts.push("installs", "finished");
  if (sales) parts.push("sold");
  if (money) parts.push("collected", "invoiced", "owed");
  if (can(p, "pipeline")) parts.push("pipeline");
  return REVENUE_PARTS.filter((x) => parts.includes(x));
}

export type RevenueInput = { from: string; to: string; repName?: string; parts?: RevenuePart[] };

export async function revenueLookup(s: AiSession, { from, to, repName, parts }: RevenueInput) {
  const [a, b] = from <= to ? [from, to] : [to, from];
  const span: Span = { gte: azMidnight(a), lt: azMidnight(addDays(b, 1)) };
  const allowed = revenuePartsFor(s);
  const want = (parts?.length ? parts : allowed).filter((x) => allowed.includes(x));
  const denied = (parts ?? []).filter((x) => !allowed.includes(x));
  const own = s.user.role.ownRecordsOnly;
  // A rep filter on anything tied to a deal: the deal owner's name.
  const repOpp: Prisma.OpportunityWhereInput | null = repName ? { owner: { name: contains(repName) } } : null;
  const linkJobs = can(s.perms, "production");

  const out: Record<string, unknown> = {
    range: a === b ? day(azMidnight(a)) : `${day(azMidnight(a))} – ${day(azMidnight(b))}`,
    ...(repName ? { rep: repName } : {}),
    ...(own ? { note: "Only this person's own customers are counted." } : {}),
    ...(denied.length ? { notAvailableForThisLogin: denied } : {}),
  };
  const jobBase: Prisma.JobWhereInput = { AND: [jobScope(s), { customer: { isTest: false } }, { NOT: { stage: { is: { key: "cancelled" } } } }, repOpp ? { opportunity: repOpp } : {}] };

  const tasks: Promise<void>[] = [];

  if (want.includes("installs")) tasks.push((async () => {
    const visits = await db.visit.findMany({
      where: { startAt: span, status: { not: "cancelled" }, job: jobBase },
      orderBy: { startAt: "asc" }, take: 1000,
      select: { startAt: true, completedAt: true, assignments: { select: { crewMember: { select: { name: true } } } },
        job: { select: { id: true, number: true, title: true, contractValue: true, jobberId: true, stage: { select: { name: true } }, customer: { select: { displayName: true } } } } },
    });
    const jobs = new Map<string, { id: string; number: number; title: string | null; value: number; customer: string; stage: string | null; days: string[]; crew: Set<string>; done: boolean; jobber: boolean }>();
    for (const v of visits) {
      const j = v.job!;
      const row = jobs.get(j.id) ?? { id: j.id, number: j.number, title: j.title, value: Number(j.contractValue), customer: j.customer.displayName, stage: j.stage?.name ?? null, days: [], crew: new Set<string>(), done: true, jobber: !!j.jobberId };
      const d = day(v.startAt);
      if (d && !row.days.includes(d)) row.days.push(d);
      v.assignments.forEach((x) => row.crew.add(x.crewMember.name));
      if (!v.completedAt) row.done = false;
      jobs.set(j.id, row);
    }
    // Install day picked on the contract, but no crew visit on the calendar yet.
    const noVisit = await db.job.findMany({
      where: { AND: [jobBase, { id: { notIn: [...jobs.keys()] } }, { quote: { contract: { installAt: span } } }, { visits: { none: { startAt: span } } }] },
      take: 200, select: { id: true, number: true, title: true, contractValue: true, customer: { select: { displayName: true } }, quote: { select: { contract: { select: { installAt: true } } } } },
    });
    const rows = [...jobs.values()];
    const total = r2(rows.reduce((t, r) => t + r.value, 0));
    out.installs = {
      jobs: rows.length, totalContractValue: total, alreadyDone: rows.filter((r) => r.done).length,
      ...(rows.some((r) => r.jobber) ? { fromJobber: rows.filter((r) => r.jobber).length } : {}),
      list: rows.slice(0, LIST).map((r) => ({ job: `#${r.number}${r.title ? ` ${r.title}` : ""}`, customer: r.customer, contractValue: r.value, days: r.days, crew: [...r.crew], stage: r.stage, done: r.done, ...(linkJobs ? { link: `/jobs/${r.id}` } : {}) })),
      ...(rows.length > LIST ? { listNote: `Only the first ${LIST} jobs are listed; the totals cover all ${rows.length}.` } : {}),
      ...(noVisit.length ? { installDateButNoCrewVisitYet: { jobs: noVisit.length, totalContractValue: r2(noVisit.reduce((t, j) => t + Number(j.contractValue), 0)),
        list: noVisit.slice(0, 10).map((j) => ({ job: `#${j.number}${j.title ? ` ${j.title}` : ""}`, customer: j.customer.displayName, contractValue: Number(j.contractValue), installDate: day(j.quote?.contract?.installAt), ...(linkJobs ? { link: `/jobs/${j.id}` } : {}) })) } } : {}),
    };
  })());

  if (want.includes("finished")) tasks.push((async () => {
    const r = await db.job.aggregate({ where: { AND: [jobBase, { completedAt: span }] }, _sum: { contractValue: true }, _count: { _all: true } });
    out.finished = { jobs: r._count._all, totalContractValue: r2(Number(r._sum.contractValue ?? 0)) };
  })());

  if (want.includes("sold")) tasks.push((async () => {
    const base = counted(span);
    const rows = await db.contract.findMany({
      where: { AND: [base, contractScope(s), repOpp ? { opportunity: repOpp } : {}] },
      select: { total: true, opportunity: { select: { owner: { select: { name: true } } } } },
    });
    // Sales carried over from the old commission app count too (as on the leaderboard), matched by rep name.
    const me = own ? s.user.name : repName;
    const old = (await carryover(span)).filter((c) => !me || c.repName.toLowerCase().includes(me.toLowerCase()));
    const byRep = new Map<string, { sales: number; revenue: number }>();
    for (const c of rows) {
      const k = c.opportunity?.owner?.name ?? "No rep";
      const v = byRep.get(k) ?? { sales: 0, revenue: 0 };
      byRep.set(k, { sales: v.sales + 1, revenue: v.revenue + Number(c.total) });
    }
    for (const c of old) {
      const v = byRep.get(c.repName) ?? { sales: 0, revenue: 0 };
      byRep.set(c.repName, { sales: v.sales + c.sales, revenue: v.revenue + Number(c.revenue) });
    }
    const sales = rows.length + old.reduce((t, c) => t + c.sales, 0);
    const revenue = r2(rows.reduce((t, c) => t + Number(c.total), 0) + old.reduce((t, c) => t + Number(c.revenue), 0));
    out.sold = { sales, revenue, avgSale: sales ? Math.round(revenue / sales) : 0,
      ...(own ? {} : { byRep: [...byRep.entries()].sort((x, y) => y[1].revenue - x[1].revenue).map(([rep, v]) => ({ rep, sales: v.sales, revenue: r2(v.revenue) })) }) };
  })());

  const invBase: Prisma.InvoiceWhereInput = { AND: [invoiceScope(s), { jobberId: null, customer: { isTest: false } },
    repOpp ? { OR: [{ job: { opportunity: repOpp } }, { contract: { opportunity: repOpp } }] } : {}] };

  if (want.includes("collected")) tasks.push((async () => {
    const pays = await db.payment.findMany({ where: { receivedAt: span, invoice: { AND: [invBase, { status: { not: "void" } }] } }, select: { amount: true, method: true } });
    const byMethod: Record<string, number> = {};
    for (const p of pays) byMethod[p.method === "financing" ? "goodleap" : p.method] = r2((byMethod[p.method === "financing" ? "goodleap" : p.method] ?? 0) + Number(p.amount));
    out.collected = { payments: pays.length, total: r2(pays.reduce((t, p) => t + Number(p.amount), 0)), byMethod };
  })());

  if (want.includes("invoiced")) tasks.push((async () => {
    const r = await db.invoice.aggregate({ where: { AND: [invBase, { status: { notIn: ["void", "draft"] } }, { issuedAt: span }] }, _sum: { total: true }, _count: { _all: true } });
    out.invoiced = { invoices: r._count._all, total: r2(Number(r._sum.total ?? 0)) };
  })());

  if (want.includes("owed")) tasks.push((async () => {
    const r = await db.invoice.aggregate({ where: { AND: [invBase, { status: { notIn: ["void", "draft"] } }, { balance: { gt: 0 } }] }, _sum: { balance: true }, _count: { _all: true } });
    out.owedToday = { invoices: r._count._all, total: r2(Number(r._sum.balance ?? 0)), note: "Every unpaid balance as of today (not just this range). GoodLeap-financed balances are paid by GoodLeap after the job is done." };
  })());

  if (want.includes("pipeline")) tasks.push((async () => {
    const r = await db.opportunity.aggregate({
      where: { AND: [opportunityScope(s), { customer: { isTest: false }, jobberRequestId: null, stage: { isWon: false, isLost: false } }, repOpp ?? {}] },
      _sum: { value: true }, _count: { _all: true },
    });
    out.openPipelineToday = { deals: r._count._all, totalValue: r2(Number(r._sum.value ?? 0)), note: "Open deals right now (not just this range); many deals have no dollar value until a quote is made." };
  })());

  await Promise.all(tasks);
  // Same order every time, whichever lookup finished first.
  const ORDER = ["installs", "sold", "collected", "invoiced", "finished", "openPipelineToday", "owedToday"];
  return Object.fromEntries(Object.entries(out).sort(([x], [y]) => ORDER.indexOf(x) - ORDER.indexOf(y)));
}
