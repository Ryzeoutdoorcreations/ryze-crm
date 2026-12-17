/**
 * Lead quality report (David, 2026-12-05): what the lead form qualifying answers say about who buys, and why sales
 * appointments didn't close (the reps' no-sale check-ins). Same rules as the other reports: RyzeOS records only
 * (no Jobber history), no test customers, Arizona time; sold = a signed sale that still counts, whenever it signed.
 */
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { counted } from "./leaderboard";
import type { ReportPeriod } from "./reports";
import { FINANCING, OBJECTIONS, PROJECT_TYPES, TIMELINES, BUDGET_BUCKETS, budgetBucket, hasQualifying, isQualified, type Financing, type Objection, type Timeline } from "./qualify";

const r2 = (v: number) => Math.round(v * 100) / 100;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const realOpp: Prisma.OpportunityWhereInput = { jobberRequestId: null, customer: { isTest: false } };

/** badData = leads closed as "Bad data" (wrong/disconnected number, fake info) from the after-call sheet (Ron, 2026-12-11) */
export type QualRow = { label: string; leads: number; badData: number; sat: number; sold: number; closeRate: number; revenue: number; avgSale: number };
export type CheckinRepRow = { id: string; name: string; ran: number; sold: number; noSale: number; missing: number; bothThere: number; followUps: number };

export async function leadQualityReport(p: ReportPeriod) {
  const now = new Date();
  const opps = await db.opportunity.findMany({ where: { ...realOpp, createdAt: p.span },
    select: { id: true, campaign: true, lostReason: true, leadSource: { select: { name: true } }, qualTimeline: true, qualBudget: true, qualDecisionMakers: true, qualProjects: true, qualHomeowner: true, qualFinancing: true,
      appointments: { where: { type: "sales", status: { notIn: ["cancelled", "no_show"] }, startAt: { lt: now } }, select: { id: true }, take: 1 } } });
  const sales = await db.contract.findMany({ where: { ...counted({ lt: now }), opportunityId: { in: opps.map((o) => o.id) } }, select: { opportunityId: true, total: true } });
  const soldBy = new Map<string, number>();
  for (const c of sales) soldBy.set(c.opportunityId!, (soldBy.get(c.opportunityId!) ?? 0) + Number(c.total));

  const row = (label: string, xs: typeof opps): QualRow => {
    const sat = xs.filter((o) => o.appointments.length).length, sold = xs.filter((o) => soldBy.has(o.id));
    const revenue = r2(sold.reduce((a, o) => a + (soldBy.get(o.id) ?? 0), 0));
    return { label, leads: xs.length, badData: xs.filter((o) => o.lostReason?.startsWith("Bad data")).length, sat, sold: sold.length, closeRate: pct(sold.length, sat), revenue, avgSale: sold.length ? revenue / sold.length : 0 };
  };
  const by = <K extends string>(labels: [K | null, string][], key: (o: (typeof opps)[number]) => K | null) =>
    labels.map(([k, label]) => row(label, opps.filter((o) => key(o) === k))).filter((r, i) => r.leads || labels[i][0] !== null);
  const yn = (v: boolean | null) => (v === null ? null : v ? "yes" : "no");

  const qualified = opps.filter(isQualified);
  const leads = {
    total: row("All leads", opps),
    asked: opps.filter(hasQualifying).length,
    qualified: row("⭐ Qualified", qualified),
    notQualified: row("Everyone else", opps.filter((o) => !isQualified(o))),
    timeline: by<Timeline>([...(Object.entries(TIMELINES) as [Timeline, string][]), [null, "Not asked"]], (o) => (o.qualTimeline as Timeline) ?? null),
    budget: [...BUDGET_BUCKETS.map((b) => b.label), "No budget given"].map((label) => row(label, opps.filter((o) => budgetBucket(o.qualBudget) === label))).filter((r) => r.leads || r.label !== "No budget given"),
    decisionMakers: by<"yes" | "no">([["yes", "Both can be there"], ["no", "Not both"], [null, "Not asked"]], (o) => yn(o.qualDecisionMakers)),
    homeowner: by<"yes" | "no">([["yes", "Homeowner"], ["no", "Not the homeowner"], [null, "Not asked"]], (o) => yn(o.qualHomeowner)),
    financing: by<Financing>([...(Object.entries(FINANCING) as [Financing, string][]), [null, "Not asked"]], (o) => (o.qualFinancing as Financing) ?? null),
    // A lead can want more than one thing, so it counts once in each project it picked.
    // Which ads bring leads that buy (David 2026-12-07): lead source + the exact campaign/ad HighLevel or the form sent.
    campaigns: [...new Set(opps.map((o) => [o.leadSource?.name ?? "No source", o.campaign].filter(Boolean).join(" · ")))]
      .map((label) => row(label, opps.filter((o) => [o.leadSource?.name ?? "No source", o.campaign].filter(Boolean).join(" · ") === label)))
      .sort((a, b) => b.leads - a.leads || a.label.localeCompare(b.label)),
    projects: PROJECT_TYPES.map((t) => row(t, opps.filter((o) => o.qualProjects.includes(t)))).filter((r) => r.leads),
  };

  // Check-ins: sales appointments that ran in the period (up to now).
  // Appointments that are over but the rep never marked Ran or No-show count as missing too (David 2026-12-16).
  const over = await db.appointment.findMany({
    where: { type: "sales", status: { in: ["ran", "scheduled", "confirmed"] }, startAt: { ...p.span, lt: new Date(Math.min(p.span.lt.getTime(), now.getTime())) }, endAt: { lte: now }, customer: { isTest: false } },
    select: { id: true, status: true, startAt: true, assignedToId: true, assignedTo: { select: { name: true } }, customerId: true, customer: { select: { displayName: true } },
      opportunity: { select: { id: true, contracts: { where: { signedAt: { not: null }, status: { not: "void" } }, select: { id: true }, take: 1 } } },
      noSale: true },
  });
  const signed = (a: (typeof over)[number]) => !!a.opportunity?.contracts.length;
  const ran = over.filter((a) => a.status === "ran");
  const unmarked = over.filter((a) => a.status !== "ran" && !a.noSale && !signed(a));
  const noSales = ran.filter((a) => a.noSale?.outcome === "no_sale").map((a) => ({ ...a, r: a.noSale! }));
  const missing = [...ran.filter((a) => !a.noSale && !signed(a)), ...unmarked].sort((a, b) => +b.startAt - +a.startAt);
  const objections = (Object.keys(OBJECTIONS) as Objection[]).map((k) => ({ key: k, label: OBJECTIONS[k], count: noSales.filter((a) => a.r.objection === k).length }))
    .filter((o) => o.count).sort((a, b) => b.count - a.count);
  const reps = new Map<string, CheckinRepRow>();
  for (const a of ran) {
    const id = a.assignedToId ?? "none";
    const r = reps.get(id) ?? { id, name: a.assignedTo?.name ?? "No rep", ran: 0, sold: 0, noSale: 0, missing: 0, bothThere: 0, followUps: 0 };
    r.ran++;
    if (a.noSale?.outcome === "no_sale") { r.noSale++; if (a.noSale.decisionMakers) r.bothThere++; if (a.noSale.followUpAt) r.followUps++; }
    else if (a.noSale?.outcome === "sold" || signed(a)) r.sold++;
    else r.missing++;
    reps.set(id, r);
  }
  for (const a of unmarked) {
    const id = a.assignedToId ?? "none";
    const r = reps.get(id) ?? { id, name: a.assignedTo?.name ?? "No rep", ran: 0, sold: 0, noSale: 0, missing: 0, bothThere: 0, followUps: 0 };
    r.missing++;
    reps.set(id, r);
  }
  const liked = noSales.filter((a) => a.r.likelihood), quoted = noSales.filter((a) => a.r.priceQuoted && Number(a.r.priceQuoted) > 0);
  const checkins = {
    ran: ran.length, noSale: noSales.length, missing: missing.length, unmarked: unmarked.length,
    bothThere: noSales.filter((a) => a.r.decisionMakers).length,
    notBoth: noSales.filter((a) => a.r.decisionMakers === false).length,
    followUps: noSales.filter((a) => a.r.followUpAt).length,
    avgLikelihood: liked.length ? Math.round((liked.reduce((s, a) => s + a.r.likelihood!, 0) / liked.length) * 10) / 10 : null,
    avgQuoted: quoted.length ? quoted.reduce((s, a) => s + Number(a.r.priceQuoted), 0) / quoted.length : null,
    quotedTotal: r2(quoted.reduce((s, a) => s + Number(a.r.priceQuoted), 0)),
    objections,
    reps: [...reps.values()].sort((a, b) => b.ran - a.ran || a.name.localeCompare(b.name)),
    // The no-sales most worth chasing first: most likely to close, then biggest quote.
    list: noSales.sort((a, b) => (b.r.likelihood ?? 0) - (a.r.likelihood ?? 0) || Number(b.r.priceQuoted ?? 0) - Number(a.r.priceQuoted ?? 0)).map((a) => ({
      id: a.id, customerId: a.customerId, customer: a.customer.displayName, rep: a.assignedTo?.name ?? "No rep", ranAt: a.startAt, signedSince: signed(a),
      objection: a.r.objection === "other" ? a.r.objectionNote ?? "Other" : OBJECTIONS[a.r.objection as Objection] ?? a.r.objection ?? "",
      note: a.r.objection === "other" ? null : a.r.objectionNote, bothThere: a.r.decisionMakers, followUpAt: a.r.followUpAt,
      quoted: a.r.priceQuoted ? Number(a.r.priceQuoted) : null, likelihood: a.r.likelihood })),
    missingList: missing.map((a) => ({ id: a.id, customerId: a.customerId, customer: a.customer.displayName, rep: a.assignedTo?.name ?? "No rep", ranAt: a.startAt, marked: a.status === "ran" })),
  };
  return { leads, checkins };
}
