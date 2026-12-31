/**
 * Reports (David, 2026-11-30). Every number here is worked out from RyzeOS records only:
 * - Jobber history never counts (David: "dont count the jobber info"): imported jobs, invoices, quotes and requests are left out.
 * - Test customers never count.
 * - A sale = a signed contract, on the day it was signed, at its full total; voided or cancelled sales drop off
 *   (the same rule as the leaderboard, `counted` in leaderboard.ts, so the two always agree).
 * - Dates are Arizona time.
 */
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { carryover, counted, leaderboardFor, type Span } from "./leaderboard";
import { repRows, subRows } from "./payouts";
import { jobMaterials } from "./vendor-bills";
import { syncedSpend, lsaLeadsAround } from "./ad-spend";
import { metaSyncedSpend } from "./meta-ad-spend";
import { matchMetaCampaign, shareMetaSpend } from "./meta-ads-core";
import { ADS_SOURCE, ARIZONA, dayIn, phoneKey } from "./google-ads-core";
import { customersWithPhone } from "./google-ads";
import { BASIS_LABEL, campaignMatches, gapMonths, matchWindowSynced, noRecordLabel, noRecordSpan, shareSourceSpend, UNMATCHED, isLsaSourceName, leadCost, LSA_MATCH_DAYS, matchLsaLeads, type CostBasis, type DealCandidate } from "./ad-spend-core";

const DAY = 86_400_000;
const r2 = (v: number) => Math.round(v * 100) / 100;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const sum = <T,>(xs: T[], f: (x: T) => number) => r2(xs.reduce((a, x) => a + f(x), 0));

// ───────────── Periods ─────────────

export const REPORT_PERIODS = { month: "This month", last_month: "Last month", quarter: "This quarter", year: "This year", all: "All time", custom: "Pick dates" } as const;
export type ReportPeriodKey = keyof typeof REPORT_PERIODS;
export type ReportPeriod = { key: ReportPeriodKey; label: string; span: Span; fromDay: string | null; toDay: string };

/** Arizona is UTC-7 all year. */
const azDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
const azStart = (day: string) => new Date(`${day}T00:00:00-07:00`);
export const azMonth = (d: Date) => azDay(d).slice(0, 7);
const isDay = (s?: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(azStart(s).getTime());
const prettyDay = (day: string) => azStart(day).toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", year: "numeric" });

export function reportPeriod(key?: string, from?: string, to?: string, now = new Date()): ReportPeriod {
  const today = azDay(now);
  const [y, m] = today.split("-").map(Number);
  const first = (yy: number, mm: number) => { const d = new Date(Date.UTC(yy, mm - 1, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`; };
  const k = (key && key in REPORT_PERIODS ? key : "month") as ReportPeriodKey;
  const make = (fromDay: string | null, toDay: string, lt: Date, label: string): ReportPeriod =>
    ({ key: k, label, fromDay, toDay, span: { ...(fromDay ? { gte: azStart(fromDay) } : {}), lt } });
  if (k === "custom" && isDay(from) && isDay(to)) {
    const [a, b] = from <= to ? [from, to] : [to, from];
    // The end day counts in full.
    return make(a, b, new Date(azStart(b).getTime() + DAY), `${prettyDay(a)} – ${prettyDay(b)}`);
  }
  if (k === "last_month") { const s = first(y, m - 1), e = first(y, m); return make(s, azDay(new Date(azStart(e).getTime() - DAY / 2)), azStart(e), "Last month"); }
  if (k === "quarter") return make(first(y, m - ((m - 1) % 3)), today, now, "This quarter");
  if (k === "year") return make(`${y}-01-01`, today, now, "This year");
  if (k === "all") return make(null, today, now, "All time");
  return { ...make(first(y, m), today, now, "This month"), key: k === "custom" ? "month" : k };
}

/** "Nov 1, 2026 – Nov 30, 2026" */
export const rangeText = (p: ReportPeriod) => (p.fromDay ? `${prettyDay(p.fromDay)} – ${prettyDay(p.toDay)}` : `Through ${prettyDay(p.toDay)}`);

/** The Arizona months a period covers (YYYY-MM), oldest first. "All time" starts at `earliest`. */
export function monthsIn(p: ReportPeriod, earliest?: Date | null): string[] {
  const start = p.span.gte ?? earliest ?? new Date();
  const end = new Date(p.span.lt.getTime() - 1);
  const out: string[] = [];
  let [y, m] = azMonth(start).split("-").map(Number);
  const last = azMonth(end);
  for (let i = 0; i < 120; i++) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push(key);
    if (key >= last) break;
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}
export const monthLabel = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/** Sits only count once they've happened, so a range ending in the future stops at now. */
const pastOnly = (span: Span): Span => ({ ...span, lt: new Date(Math.min(span.lt.getTime(), Date.now())) });

// ───────────── Who sees which report ─────────────

export { REPORT_TABS, reportTabsFor, type ReportTab } from "./report-tabs";

// Records that count: made in RyzeOS (not imported from Jobber), for real customers.
export const realOpp: Prisma.OpportunityWhereInput = { jobberRequestId: null, customer: { isTest: false } };
const realInvoice: Prisma.InvoiceWhereInput = { jobberId: null, customer: { isTest: false } };
const realJob: Prisma.JobWhereInput = { jobberId: null, customer: { isTest: false } };

// ───────────── Sales ─────────────

export type SalesMonth = { month: string; sales: number; revenue: number; sits: number; closeRate: number; avgSale: number };

/**
 * Sales by rep (the leaderboard's numbers, so the two always match: it includes sales carried over from the old
 * commission app) and company sales by month. Pass repId for one rep's own numbers.
 */
export async function salesReport(p: ReportPeriod, repId?: string) {
  const rows = (await leaderboardFor(p.span)).filter((r) => !repId || r.id === repId);
  const old = await carryover(p.span);
  const [contracts, sits] = await Promise.all([
    db.contract.findMany({ where: { ...counted(p.span), ...(repId ? { opportunity: { ...counted(p.span).opportunity, ownerId: repId } } : {}) },
      select: { total: true, depositInAt: true } }),
    db.appointment.findMany({ where: { type: "sales", status: { notIn: ["cancelled", "no_show"] }, startAt: pastOnly(p.span), customer: { isTest: false }, ...(repId ? { assignedToId: repId } : {}) },
      select: { startAt: true } }),
  ]);
  const repName = repId ? rows[0]?.name : null;
  const oldMine = repId ? old.filter((o) => o.onBoard && repName && o.repName.trim().toLowerCase() === repName.trim().toLowerCase()) : old;
  const earliest = [...contracts.map((c) => c.depositInAt!), ...sits.map((s) => s.startAt), ...oldMine.map((o) => o.soldOn)].sort((a, b) => +a - +b)[0];
  const months: SalesMonth[] = monthsIn(p, earliest).map((month) => {
    const c = contracts.filter((x) => azMonth(x.depositInAt!) === month), o = oldMine.filter((x) => azMonth(x.soldOn) === month);
    const sales = c.length + o.reduce((a, x) => a + x.sales, 0);
    const revenue = r2(sum(c, (x) => Number(x.total)) + sum(o, (x) => Number(x.revenue)));
    // Carried-over sales bring their sits with them, so the close rate compares like with like.
    const s = sits.filter((x) => azMonth(x.startAt) === month).length + o.reduce((a, x) => a + x.sits, 0);
    return { month, sales, revenue, sits: s, closeRate: pct(sales, s), avgSale: sales ? revenue / sales : 0 };
  });
  const total = months.reduce((a, m) => ({ sales: a.sales + m.sales, revenue: r2(a.revenue + m.revenue), sits: a.sits + m.sits }), { sales: 0, revenue: 0, sits: 0 });
  const carried = { sales: oldMine.reduce((a, x) => a + x.sales, 0), revenue: sum(oldMine, (x) => Number(x.revenue)) };
  return { rows, months, total: { ...total, closeRate: pct(total.sales, total.sits), avgSale: total.sales ? total.revenue / total.sales : 0 }, carried };
}

// ───────────── Setters ─────────────

export type SetterRow = { id: string; name: string; set: number; upcoming: number; cancelled: number; noShow: number; sat: number; sold: number; revenue: number; sitRate: number; closeRate: number };

/**
 * Sales appointments booked in the period, by who set them (the deal's setter: whoever booked it, or the brand
 * ambassador for event leads), and how they turned out. Sold = the deal has a sale that still counts, whenever it signed.
 */
export async function setterReport(p: ReportPeriod, setterId?: string) {
  const appts = await db.appointment.findMany({
    where: { type: "sales", createdAt: p.span, customer: { isTest: false }, opportunity: { ...realOpp, setterId: setterId ?? { not: null } } },
    select: { status: true, startAt: true, opportunityId: true, opportunity: { select: { setterId: true, setter: { select: { name: true } } } } },
  });
  const oppIds = [...new Set(appts.map((a) => a.opportunityId!))];
  const sales = await db.contract.findMany({ where: { ...counted({ lt: new Date() }), opportunityId: { in: oppIds } }, select: { opportunityId: true, total: true } });
  const soldBy = new Map<string, number>();
  for (const c of sales) soldBy.set(c.opportunityId!, (soldBy.get(c.opportunityId!) ?? 0) + Number(c.total));
  const now = Date.now();
  const by = new Map<string, SetterRow & { opps: Set<string> }>();
  for (const a of appts) {
    const id = a.opportunity!.setterId!;
    const r = by.get(id) ?? { id, name: a.opportunity!.setter?.name ?? "Unknown", set: 0, upcoming: 0, cancelled: 0, noShow: 0, sat: 0, sold: 0, revenue: 0, sitRate: 0, closeRate: 0, opps: new Set<string>() };
    r.set++;
    if (a.status === "cancelled") r.cancelled++;
    else if (a.status === "no_show") r.noShow++;
    else if (a.startAt.getTime() > now) r.upcoming++;
    else r.sat++;
    r.opps.add(a.opportunityId!);
    by.set(id, r);
  }
  const rows: SetterRow[] = [...by.values()].map(({ opps, ...r }) => {
    const sold = [...opps].filter((o) => soldBy.has(o));
    const happened = r.set - r.upcoming;
    return { ...r, sold: sold.length, revenue: r2(sold.reduce((a, o) => a + (soldBy.get(o) ?? 0), 0)), sitRate: pct(r.sat, happened), closeRate: pct(sold.length, r.sat) };
  }).sort((a, b) => b.set - a.set || a.name.localeCompare(b.name));
  const t = rows.reduce((a, r) => ({ set: a.set + r.set, upcoming: a.upcoming + r.upcoming, cancelled: a.cancelled + r.cancelled, noShow: a.noShow + r.noShow, sat: a.sat + r.sat, sold: a.sold + r.sold, revenue: r2(a.revenue + r.revenue) }),
    { set: 0, upcoming: 0, cancelled: 0, noShow: 0, sat: 0, sold: 0, revenue: 0 });
  return { rows, total: { ...t, sitRate: pct(t.sat, t.set - t.upcoming), closeRate: pct(t.sold, t.sat) } };
}

/**
 * "Unconfirmed issued" sales appointments (David + Ron, 2026-12-09): the customer never confirmed but the rep went anyway.
 * By appointment day in the period, how they turned out, next to the ones that were confirmed, so the office can see if it's worth it.
 */
export async function unconfirmedReport(p: ReportPeriod) {
  const appts = await db.appointment.findMany({
    where: { type: "sales", startAt: p.span, customer: { isTest: false }, opportunity: realOpp, OR: [{ unconfirmedIssued: true }, { status: { in: ["confirmed", "ran", "no_show"] } }] },
    select: { status: true, startAt: true, unconfirmedIssued: true, opportunityId: true } });
  const sold = new Set((await db.contract.findMany({ where: { ...counted({ lt: new Date() }), opportunityId: { in: [...new Set(appts.map((a) => a.opportunityId!))] } }, select: { opportunityId: true } })).map((c) => c.opportunityId));
  const now = Date.now();
  const tally = (list: typeof appts) => {
    const r = { issued: list.length, sat: 0, noShow: 0, cancelled: 0, upcoming: 0, sold: 0, sitRate: 0, closeRate: 0 };
    for (const a of list) {
      if (a.status === "cancelled") r.cancelled++;
      else if (a.status === "no_show") r.noShow++;
      else if (a.startAt.getTime() > now) r.upcoming++;
      else { r.sat++; if (sold.has(a.opportunityId)) r.sold++; }
    }
    return { ...r, sitRate: pct(r.sat, r.issued - r.upcoming - r.cancelled), closeRate: pct(r.sold, r.sat) };
  };
  return { unconfirmed: tally(appts.filter((a) => a.unconfirmedIssued)), confirmed: tally(appts.filter((a) => !a.unconfirmedIssued && a.status !== "cancelled")) };
}

// ───────────── Lead sources ─────────────

export type SourceRow = { id: string | null; name: string; leads: number; sat: number; sold: number; revenue: number; spend: number; typedSpend: number; boothFees: number;
  /** Spend pulled from Google Ads or Meta for the months fully synced, as the platform reports it (credits not subtracted) */
  syncedSpend: number;
  /** Which platform syncedSpend came from (null = none) */
  syncedFrom: "google" | "meta" | null;
  /** Typed spend left out because Google's or Meta's numbers cover that month (so it isn't counted twice) */
  typedIgnored: number;
  costPerLead: number | null; costPerSale: number | null; roi: number | null; closeRate: number };

/**
 * Leads that came in during the period, by lead source, and what came of them (sat = had a sales appointment that
 * happened; sold = has a sale that still counts, whenever it signed). Spend = what the office typed for each month
 * the period touches, plus booth fees from the Events page for events in the period (Events source).
 * Google LSA / Google Ads: months RyzeOS has fully synced from Google Ads use Google's spend for the period's days
 * instead of the typed amount, exactly as Google reports it (src/lib/ad-spend.ts). Other months still use the typed box.
 * LSA credits are never subtracted (Google doesn't document whether its cost already nets them); they're shown as an estimate.
 * Meta (review branch): the same, from the Meta ad account the Owner picked (src/lib/meta-ad-spend.ts), for the source named "Meta".
 */
export async function leadSourceReport(p: ReportPeriod) {
  const months = monthsIn(p, (await db.opportunity.findFirst({ where: realOpp, orderBy: { createdAt: "asc" }, select: { createdAt: true } }))?.createdAt);
  const [opps, sources, spend, events] = await Promise.all([
    db.opportunity.findMany({ where: { ...realOpp, createdAt: p.span },
      select: { id: true, leadSourceId: true, customer: { select: { leadSourceId: true } },
        appointments: { where: { type: "sales", status: { notIn: ["cancelled", "no_show"] }, startAt: { lt: new Date() } }, select: { id: true }, take: 1 } } }),
    db.leadSource.findMany({ orderBy: { name: "asc" } }),
    db.marketingSpend.findMany({ where: p.span.gte ? { month: { in: months } } : {} }),
    db.event.findMany({ where: { status: { not: "cancelled" }, cost: { not: null }, startDay: { gte: p.fromDay ?? "0000-00-00", lte: p.toDay } }, select: { cost: true } }),
  ]);
  const sales = await db.contract.findMany({ where: { ...counted({ lt: new Date() }), opportunityId: { in: opps.map((o) => o.id) } }, select: { opportunityId: true, total: true } });
  const soldBy = new Map<string, number>();
  for (const c of sales) soldBy.set(c.opportunityId!, (soldBy.get(c.opportunityId!) ?? 0) + Number(c.total));
  const eventsSource = sources.find((s) => s.channel === "events")?.id ?? null;
  const booth = sum(events, (e) => Number(e.cost));
  const [synced, meta] = await Promise.all([syncedSpend(months, p.fromDay, p.toDay), metaSyncedSpend(months, p.fromDay, p.toDay)]);
  // Synced spend per source name, with the months each platform fully covers (Google and Meta are covered separately).
  const platformSpend = new Map<string, { byMonth: Map<string, number>; covered: Set<string>; platform: "google" | "meta" }>();
  for (const [n, byMonth] of synced.spend) platformSpend.set(n.toLowerCase(), { byMonth, covered: synced.coveredMonths, platform: "google" });
  // Meta spend belongs to the lead source the Owner picked (by id, never by name), and only then.
  const metaFor = (id: string | null) => (meta.leadSourceId && id === meta.leadSourceId && meta.coveredMonths.size ? { byMonth: meta.spend, covered: meta.coveredMonths, platform: "meta" as const } : undefined);
  // Google spend for a source with no matching lead source still shows, as its own row with no leads.
  const syncedNames = [...synced.spend.keys()];
  const extra = syncedNames.filter((n) => !sources.some((s) => s.name.toLowerCase() === n.toLowerCase())).map((n) => ({ id: `google:${n}` as string | null, name: n, active: true }));
  const all = [...sources.map((s) => ({ id: s.id as string | null, name: s.name, active: s.active })), ...extra, { id: null, name: "No source picked", active: true }].map((s) => {
    const mine = opps.filter((o) => (o.leadSourceId ?? o.customer.leadSourceId ?? null) === s.id);
    const sold = mine.filter((o) => soldBy.has(o.id));
    const fromPlatform = s.id === null ? undefined : metaFor(s.id) ?? (meta.leadSourceId === s.id ? undefined : platformSpend.get(s.name.toLowerCase()));
    const typedRows = s.id ? spend.filter((x) => x.leadSourceId === s.id) : [];
    // A month Google/Meta fully covers for this source uses its number; the typed one is left out so it isn't counted twice.
    const usesSynced = (month: string) => !!fromPlatform && fromPlatform.covered.has(month);
    const typedSpend = sum(typedRows.filter((x) => !usesSynced(x.month)), (x) => Number(x.amount));
    const typedIgnored = sum(typedRows.filter((x) => usesSynced(x.month)), (x) => Number(x.amount));
    const syncedTotal = fromPlatform ? r2([...fromPlatform.byMonth.values()].reduce((a, v) => a + v, 0)) : 0;
    const boothFees = s.id && s.id === eventsSource ? booth : 0;
    const total = r2(typedSpend + syncedTotal + boothFees), revenue = r2(sold.reduce((a, o) => a + (soldBy.get(o.id) ?? 0), 0));
    return { id: s.id, name: s.name, leads: mine.length, sat: mine.filter((o) => o.appointments.length).length, sold: sold.length, revenue, spend: total, typedSpend, boothFees, syncedSpend: syncedTotal, syncedFrom: fromPlatform ? fromPlatform.platform : null, typedIgnored,
      costPerLead: total && mine.length ? total / mine.length : null, costPerSale: total && sold.length ? total / sold.length : null,
      roi: total ? revenue / total : null, closeRate: pct(sold.length, mine.filter((o) => o.appointments.length).length), active: s.active };
  });
  // Show every active source (so the office sees where spend is missing), and any other source with leads or spend.
  const rows: SourceRow[] = all.filter((r) => r.leads || r.spend || (r.active && r.id !== null && !/jobber/i.test(r.name)))
    .map(({ active, ...r }) => (void active, r))
    .sort((a, b) => b.revenue - a.revenue || b.leads - a.leads);
  const t = rows.reduce((a, r) => ({ leads: a.leads + r.leads, sat: a.sat + r.sat, sold: a.sold + r.sold, revenue: r2(a.revenue + r.revenue), spend: r2(a.spend + r.spend) }), { leads: 0, sat: 0, sold: 0, revenue: 0, spend: 0 });
  return { rows, months, google: { zoneProblem: synced.zoneProblem, synced: synced.synced, gapMonths: synced.zoneProblem ? [] : gapMonths(months, synced.synced, dayIn(new Date(), ARIZONA)), coveredMonths: [...synced.coveredMonths], lsaCredited: synced.lsaCredited, lsaEstCredits: synced.lsaEstCredits, lsa: [...synced.lsa].map(([month, v]) => ({ month, ...v })) },
    meta: { accountId: meta.accountId, leadSourceId: meta.leadSourceId, synced: meta.synced, coveredMonths: [...meta.coveredMonths], gapMonths: meta.gapMonths,
      settlingMonths: meta.settlingMonths, timeZone: meta.timeZone, zoneProblem: meta.zoneProblem },
    total: { ...t, costPerLead: t.spend && t.leads ? t.spend / t.leads : null, costPerSale: t.spend && t.sold ? t.spend / t.sold : null, roi: t.spend ? t.revenue / t.spend : null, closeRate: pct(t.sold, t.sat) } };
}

// ───────────── Lead costs (lead by lead) ─────────────

export type LeadCostRow = { oppId: string; customerId: string; customer: string; day: string; source: string; campaign: string | null; cost: number | null; basis: CostBasis; basisLabel: string;
  lsaType: string | null; sat: boolean; sold: boolean; revenue: number };
export type LsaUnmatchedRow = { googleId: string; receivedAt: Date; leadType: string | null; charged: boolean; creditState: string | null; name: string | null; phone: string | null; customerId: string | null; reason: string };

/**
 * Every lead that came in during the period, one row each, with what it cost (David 2026-12-16, build 4 of the cost
 * per lead plan). LSA cost is always the month's average (Google gives no per-lead price); see leadCost() for the order.
 *
 * Google's LSA leads are tied to deals one-to-one by matchLsaLeads() (David 2026-12-17: never guess): only a deal
 * marked Google LSA gets an LSA cost, and only when it is the one possible deal for that lead and the lead is the one
 * possible lead for it. Anything else shows as uncertain with no cost, and every LSA lead in the period that isn't
 * tied to a deal is listed with the reason.
 */
export async function leadCostReport(p: ReportPeriod) {
  const src = await leadSourceReport(p);
  const months = src.months;
  const [synced, meta] = await Promise.all([syncedSpend(months, p.fromDay, p.toDay), metaSyncedSpend(months, p.fromDay, p.toDay)]);
  const dealSelect = { id: true, createdAt: true, campaign: true, leadSourceId: true, customer: { select: { id: true, displayName: true, leadSourceId: true } } } as const;
  const opps = await db.opportunity.findMany({ where: { ...realOpp, createdAt: p.span }, orderBy: { createdAt: "desc" },
    select: { ...dealSelect, appointments: { where: { type: "sales", status: { notIn: ["cancelled", "no_show"] }, startAt: { lt: new Date() } }, select: { id: true }, take: 1 } } });
  const sales = await db.contract.findMany({ where: { ...counted({ lt: new Date() }), opportunityId: { in: opps.map((o) => o.id) } }, select: { opportunityId: true, total: true } });
  const soldBy = new Map<string, number>();
  for (const c of sales) soldBy.set(c.opportunityId!, (soldBy.get(c.opportunityId!) ?? 0) + Number(c.total));
  const sourceById = new Map(src.rows.map((r) => [r.id, r]));
  const names = new Map((await db.leadSource.findMany({ select: { id: true, name: true } })).map((s) => [s.id, s.name]));
  const azDayOf = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });

  // Google's LSA leads (connected account only) and every deal that could pair with them. The window is padded by
  // twice the match distance so one-to-one is judged on all the deals and leads that could compete, not just this period's.
  // Calendar days in Arizona can span up to a day more than 24-hour blocks, so pad by a day per side.
  const pad = 2 * (LSA_MATCH_DAYS + 1);
  const padMs = pad * 86_400_000;
  // Google's account zone doesn't keep Arizona time (or isn't known): no Google lead data is used at all.
  const googleOk = !!synced.accountId && !synced.zoneProblem;
  const lsa = googleOk ? await lsaLeadsAround(synced.accountId!, p.span.gte, p.span.lt, [...new Set(opps.map((o) => o.customer.id))], pad) : { inPeriod: [], all: [] };
  const custIds = [...new Set([...opps.map((o) => o.customer.id), ...lsa.all.map((l) => l.customerId).filter((c): c is string => !!c)])];
  const nearDeals = custIds.length && googleOk ? await db.opportunity.findMany({ where: { ...realOpp, customerId: { in: custIds },
    createdAt: { ...(p.span.gte ? { gte: new Date(p.span.gte.getTime() - padMs) } : {}), lt: new Date(p.span.lt.getTime() + padMs) } }, select: dealSelect }) : [];
  const sourceOf = (o: { leadSourceId: string | null; customer: { leadSourceId: string | null } }) => o.leadSourceId ?? o.customer.leadSourceId ?? null;
  const asDeal = (o: (typeof nearDeals)[number]): DealCandidate => {
    const sid = sourceOf(o), name = sid ? names.get(sid) ?? null : null;
    return { id: o.id, customerId: o.customer.id, createdAt: o.createdAt, source: !sid ? "none" : isLsaSourceName(name) ? "lsa" : "other", sourceName: name };
  };
  // "No record in Google" only means something when Google's leads for that day were fully pulled.
  const today = dayIn(new Date(), ARIZONA);
  const daySynced = (d: DealCandidate) => matchWindowSynced(synced.synced, dayIn(d.createdAt, ARIZONA), today);
  const { byLead, byDeal } = matchLsaLeads(lsa.all.map((l) => ({ id: l.googleId, customerId: l.customerId, receivedAt: l.receivedAt })), nearDeals.map(asDeal), daySynced);
  const leadById = new Map(lsa.all.map((l) => [l.googleId, l]));

  // A matched lead's month may fall outside the report's months: load its LSA average too.
  const lsaMonthOf = (l: { receivedAt: Date }) => dayIn(l.receivedAt, ARIZONA).slice(0, 7);
  const extraMonths = [...new Set([...byDeal.values()].flatMap((m) => m.status === "matched" ? [lsaMonthOf(leadById.get(m.leadId)!)] : []))].filter((m) => !synced.lsa.has(m)).sort();
  const lsaAvgs = new Map(synced.lsa);
  if (extraMonths.length) for (const [m, v] of (await syncedSpend(extraMonths, p.fromDay, p.toDay)).lsa) lsaAvgs.set(m, v);

  // A campaign's RyzeOS leads per month, for its average (only synced, non-LSA campaigns). Deals marked Google Ads match
  // only Google Ads campaigns, and deals from the lead source picked for Meta only Meta campaigns, so another source's
  // lead never takes a share of a platform's campaign spend (and there are no cross-platform name matches).
  // Meta's own split applies only when Meta figures are in use for this period (zone OK and a month covered). Otherwise
  // the Meta source is like any other: its leads share its typed spend with the generic labels (never "Meta spend").
  const metaActive = !!meta.leadSourceId && !meta.zoneProblem && meta.coveredMonths.size > 0;
  const isMeta = (o: (typeof opps)[number]) => metaActive && sourceOf(o) === meta.leadSourceId;
  const campaignLeads = new Map<string, number>();
  const matchFor = (o: (typeof opps)[number]) => {
    const sid = sourceOf(o);
    const month = azDayOf(o.createdAt).slice(0, 7);
    if (isMeta(o)) { const m = matchMetaCampaign(o.campaign, month, meta.campaigns); return m.status === "matched" ? m.campaign : null; }
    if (!sid || (names.get(sid) ?? "").toLowerCase() !== ADS_SOURCE.toLowerCase()) return null;
    return synced.campaigns.find((c) => c.month === month && campaignMatches(o.campaign, c.name)) ?? null;
  };
  for (const o of opps) { const c = matchFor(o); if (c) campaignLeads.set(`${c.month}\u0000${c.name}`, (campaignLeads.get(`${c.month}\u0000${c.name}`) ?? 0) + 1); }
  // Meta leads share the Meta source's spend so the shares add up to it, never more (each labelled as an average).
  const metaShares = shareMetaSpend({ sourceSpend: meta.leadSourceId ? sourceById.get(meta.leadSourceId)?.spend ?? 0 : 0,
    leads: opps.filter(isMeta).map((o) => { const c = matchFor(o); return { id: o.id, campaign: c ? { key: `${c.month}\u0000${c.name}`, month: c.month, spend: c.spend } : null }; }) });
  const first: (LeadCostRow & { sourceKey: string | null })[] = opps.map((o) => {
    const sourceId = sourceOf(o);
    const m = byDeal.get(o.id) ?? { status: "none" as const };
    const lead = m.status === "matched" ? leadById.get(m.leadId)! : null;
    let cost: number | null, basis: CostBasis, note = "", exact = "", label: string | null = null;
    if (m.status === "uncertain") { cost = null; basis = "lsa_uncertain"; note = m.reason; }
    else if (m.status === "no_record") { cost = null; basis = "lsa_no_record"; exact = noRecordLabel(noRecordSpan(synced.synced, dayIn(o.createdAt, ARIZONA), today)); }
    else {
      const c = matchFor(o);
      const share = !lead ? metaShares.get(o.id) : undefined;
      // Meta never gives a price per lead: its share is an average and says so.
      if (share) ({ cost, basis, label } = share);
      else ({ cost, basis } = leadCost({ lsa: lead, lsaAvg: lead ? lsaAvgs.get(lsaMonthOf(lead))?.avg ?? null : null,
        campaign: c ? { spend: c.spend, leads: campaignLeads.get(`${c.month}\u0000${c.name}`) ?? 0 } : null, sourceAvg: null }));
    }
    return { sourceKey: sourceId, oppId: o.id, customerId: o.customer.id, customer: o.customer.displayName, day: azDayOf(o.createdAt), source: sourceId ? names.get(sourceId) ?? "?" : "No source picked",
      campaign: o.campaign, cost, basis, basisLabel: exact || label || (note ? `${BASIS_LABEL[basis]} (${note.charAt(0).toLowerCase()}${note.slice(1)})` : BASIS_LABEL[basis]),
      lsaType: lead?.leadType ?? null, sat: o.appointments.length > 0, sold: soldBy.has(o.id), revenue: r2(soldBy.get(o.id) ?? 0) };
  });
  // Leads with no LSA / campaign cost share what's left of their source's spend (never the same dollars twice).
  const after = new Map<string, { cost: number | null; basis: CostBasis }>();
  // The Meta source is skipped: shareMetaSpend above already split all of its spend (the same dollars, never twice).
  for (const key of new Set(first.map((r) => r.sourceKey)))
    if (!(metaActive && key === meta.leadSourceId)) for (const r of shareSourceSpend(sourceById.get(key)?.spend ?? null, first.filter((x) => x.sourceKey === key))) after.set(r.oppId, r);
  for (const r of first) {
    const a = after.get(r.oppId); // Meta-source rows aren't in the map: their shares are already set.
    if (a && a.basis !== r.basis) Object.assign(r, { cost: a.cost, basis: a.basis, basisLabel: BASIS_LABEL[a.basis] });
  }
  const rows: LeadCostRow[] = first.map(({ sourceKey, ...r }) => (void sourceKey, r));
  // Every LSA lead Google logged in the period that isn't tied to exactly one deal, and why.
  const unmatched: LsaUnmatchedRow[] = (await Promise.all(lsa.inPeriod.map(async (l) => {
    const m = byLead.get(l.googleId);
    if (!m || m.status !== "unmatched") return null;
    // No customer: say whether the phone fits nobody or more than one customer (the sync leaves both unlinked).
    const reason = m.reason === UNMATCHED.noCustomer && (await customersWithPhone(phoneKey(l.phone))).length > 1 ? UNMATCHED.manyCustomers : m.reason;
    return { ...l, reason };
  }))).filter((x): x is LsaUnmatchedRow => !!x).sort((a, b) => +b.receivedAt - +a.receivedAt);
  const costed = rows.filter((r) => r.cost !== null);
  return { rows, unmatched, google: src.google, meta: src.meta, total: { leads: rows.length, costed: costed.length, uncertain: rows.filter((r) => r.basis === "lsa_uncertain" || r.basis === "lsa_no_record").length,
    cost: sum(costed, (r) => r.cost ?? 0), sat: rows.filter((r) => r.sat).length, sold: rows.filter((r) => r.sold).length } };
}

/** The spend grid: each lead source × month, for the office to fill in. */
export async function spendGrid(months: string[]) {
  const [sources, spend] = await Promise.all([
    db.leadSource.findMany({ where: { NOT: { name: { contains: "Jobber", mode: "insensitive" } } }, orderBy: { name: "asc" } }),
    db.marketingSpend.findMany({ where: { month: { in: months } } }),
  ]);
  return { sources: sources.filter((s) => s.active || spend.some((x) => x.leadSourceId === s.id)), spend };
}

// ───────────── Money ─────────────

/** How a payment was taken, in words. */
export const METHOD_LABELS: Record<string, string> = { goodleap: "GoodLeap", financing: "GoodLeap", card: "Card", ach: "ACH / bank", check: "Check", cash: "Cash" };
export const AGING = ["Not due yet", "1–30 days late", "31–60 days late", "61–90 days late", "90+ days late"] as const;

/** Payments that came in during a period. */
const paidIn = (span: Span): Prisma.PaymentWhereInput => ({ receivedAt: span, invoice: { ...realInvoice, status: { not: "void" } } });
export const collectedIn = async (span: Span) => r2(Number((await db.payment.aggregate({ where: paidIn(span), _sum: { amount: true } }))._sum.amount ?? 0));

/** Every invoice with money still owed today, and how late it is. */
export async function owedNow() {
  const open = await db.invoice.findMany({ where: { ...realInvoice, status: { notIn: ["void", "draft"] }, balance: { gt: 0 } },
    select: { id: true, number: true, kind: true, total: true, balance: true, dueAt: true, issuedAt: true, customer: { select: { id: true, displayName: true } },
      contract: { select: { paymentMethod: true } }, job: { select: { number: true, completedAt: true, quote: { select: { contract: { select: { paymentMethod: true } } } } } } },
    orderBy: { dueAt: "asc" } });
  const today = azStart(azDay(new Date())).getTime();
  return open.map((i) => {
    // The job's one invoice (made at signing) has no due date: what's left after the deposit is due once the job is
    // finished, so it isn't late before then. Other invoices without a due date are due when sent.
    const due = i.dueAt ?? (i.kind === "project" ? i.job?.completedAt ?? null : i.issuedAt);
    const late = due ? Math.floor((today - azStart(azDay(due)).getTime()) / DAY) : -1;
    const bucket = late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : late <= 90 ? 3 : 4;
    const goodleap = (i.contract?.paymentMethod ?? i.job?.quote?.contract?.paymentMethod) === "financing";
    return { id: i.id, number: i.number, customer: i.customer.displayName, customerId: i.customer.id, job: i.job?.number ?? null, jobDone: !!i.job?.completedAt,
      total: Number(i.total), balance: Number(i.balance), due, daysLate: Math.max(0, late), bucket, goodleap };
  });
}

/**
 * Sold (signed contracts) vs. invoiced (invoices sent in the period, not drafts or voided) vs. collected (payments
 * received in the period), plus every unpaid balance as of today, grouped by how late it is. Balances on GoodLeap-financed
 * jobs are shown apart, since GoodLeap only pays once the job is complete and submitted for funding.
 */
export async function moneyReport(p: ReportPeriod) {
  const [sold, invoices, payments, owed] = await Promise.all([
    db.contract.findMany({ where: counted(p.span), select: { total: true, depositInAt: true } }),
    db.invoice.findMany({ where: { ...realInvoice, status: { notIn: ["void", "draft"] }, issuedAt: p.span }, select: { total: true, issuedAt: true } }),
    db.payment.findMany({ where: paidIn(p.span), select: { amount: true, method: true, receivedAt: true } }),
    owedNow(),
  ]);
  const earliest = [...sold.map((c) => c.depositInAt!), ...invoices.map((i) => i.issuedAt!), ...payments.map((x) => x.receivedAt)].sort((a, b) => +a - +b)[0];
  const months = monthsIn(p, earliest).map((month) => ({
    month,
    sold: sum(sold.filter((c) => azMonth(c.depositInAt!) === month), (c) => Number(c.total)),
    invoiced: sum(invoices.filter((i) => azMonth(i.issuedAt!) === month), (i) => Number(i.total)),
    collected: sum(payments.filter((x) => azMonth(x.receivedAt) === month), (x) => Number(x.amount)),
  }));
  const byMethod = new Map<string, number>();
  for (const x of payments) { const k = METHOD_LABELS[x.method] ?? x.method; byMethod.set(k, r2((byMethod.get(k) ?? 0) + Number(x.amount))); }
  const aging = (rows: typeof owed) => AGING.map((label, b) => ({ label, amount: sum(rows.filter((r) => r.bucket === b), (r) => r.balance), count: rows.filter((r) => r.bucket === b).length }));
  return {
    months,
    sold: sum(sold, (c) => Number(c.total)), soldCount: sold.length,
    invoiced: sum(invoices, (i) => Number(i.total)), invoiceCount: invoices.length,
    collected: sum(payments, (x) => Number(x.amount)), byMethod: [...byMethod.entries()].sort((a, b) => b[1] - a[1]),
    owed, customerAging: aging(owed.filter((r) => !r.goodleap)), goodleapAging: aging(owed.filter((r) => r.goodleap)),
    owedTotal: sum(owed, (r) => r.balance), owedCustomer: sum(owed.filter((r) => !r.goodleap), (r) => r.balance), owedGoodleap: sum(owed.filter((r) => r.goodleap), (r) => r.balance),
  };
}

// ───────────── Production ─────────────

/**
 * Jobs in each production stage today, jobs finished in the period (moved to Completed/Payment Pending), and how long
 * jobs took: days from the contract being signed to the install day the rep picked, and to the job being finished.
 */
export async function productionReport(p: ReportPeriod) {
  const [stages, finished] = await Promise.all([
    db.pipelineStage.findMany({ where: { pipeline: "PRODUCTION" }, orderBy: { order: "asc" },
      select: { id: true, key: true, name: true, color: true, jobs: { where: realJob, select: { contractValue: true, stageEnteredAt: true } } } }),
    db.job.findMany({ where: { ...realJob, completedAt: p.span, NOT: { stage: { is: { key: "cancelled" } } } },
      select: { id: true, number: true, title: true, contractValue: true, completedAt: true, customer: { select: { displayName: true } },
        quote: { select: { contract: { select: { signedAt: true, installAt: true } } } } }, orderBy: { completedAt: "desc" } }),
  ]);
  const now = Date.now();
  const byStage = stages.map((s) => ({ key: s.key, name: s.name, color: s.color, jobs: s.jobs.length, value: sum(s.jobs, (j) => Number(j.contractValue)),
    avgDaysInStage: s.jobs.length ? Math.round(s.jobs.reduce((a, j) => a + (now - j.stageEnteredAt.getTime()) / DAY, 0) / s.jobs.length) : 0 }));
  const days = (a?: Date | null, b?: Date | null) => (a && b ? Math.max(0, Math.round((azStart(azDay(b)).getTime() - azStart(azDay(a)).getTime()) / DAY)) : null);
  const rows = finished.map((j) => {
    const c = j.quote?.contract;
    return { id: j.id, number: j.number, title: j.title, customer: j.customer.displayName, value: Number(j.contractValue), completedAt: j.completedAt!,
      signedAt: c?.signedAt ?? null, installAt: c?.installAt ?? null, toInstall: days(c?.signedAt, c?.installAt), toFinish: days(c?.signedAt, j.completedAt) };
  });
  const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null); return v.length ? Math.round((v.reduce((a, x) => a + x, 0) / v.length) * 10) / 10 : null; };
  const earliest = rows.map((r) => r.completedAt).sort((a, b) => +a - +b)[0];
  const months = monthsIn(p, earliest).map((month) => {
    const m = rows.filter((r) => azMonth(r.completedAt) === month);
    return { month, finished: m.length, value: sum(m, (r) => r.value) };
  });
  const open = byStage.filter((s) => !["closed_out", "cancelled"].includes(s.key));
  return { byStage, open: { jobs: open.reduce((a, s) => a + s.jobs, 0), value: sum(open, (s) => s.value) }, rows, months,
    finished: rows.length, finishedValue: sum(rows, (r) => r.value), avgToInstall: avg(rows.map((r) => r.toInstall)), avgToFinish: avg(rows.map((r) => r.toFinish)) };
}

// ───────────── Profit per job ─────────────

export type ProfitRow = {
  id: string; number: number; customer: string; title: string | null; completedAt: Date | null; price: number;
  materials: number; poCount: number; materialsFinal: boolean; billed: number; billCount: number;
  crewPay: number; crewFinal: boolean; commission: number; commissionFinal: boolean;
  feePct: number | null; fee: number; financed: boolean;
  /** Where the fee % came from: the finalized commission (locked here), a plan, or typed in by hand on the job page. */
  feeLocked: boolean; feePlan: string | null; lender: string; financedAmount: number;
  /** Extra job costs typed on the job page's Profit card (David 2026-12-20), e.g. dump fees, equipment rental, permits. */
  expenses: { id: string; title: string; total: number; date: Date | null; fromJobber: boolean }[]; other: number;
  cost: number; profit: number; margin: number; notes: string[];
  /** How each sub crew's pay is worked out (the job page's Profit card shows it). */
  subs: { crew: { id: string; name: string; sheet: string | null }; expected: number; dedTotal: number; paid: number | null;
    lines: { name: string; quantity: number; unit: string; rate: number; expected: number; service: string | null }[];
    unpaid: { name: string; quantity: number; unit: string; why: string }[] }[];
};

export const profitSelect = { id: true, number: true, title: true, completedAt: true, customer: { select: { displayName: true } },
  quote: { select: { contract: { select: { total: true, depositAmount: true, paymentMethod: true } } } },
  changeOrders: { where: { status: "approved", appliedAt: { not: null } }, select: { total: true } } } satisfies Prisma.JobSelect;

/**
 * Contract price (plus signed change orders) minus
 * - materials: each purchase order (not cancelled) at its approved vendor bill once there is one, otherwise quantity × unit cost
 *   (estimate), plus approved vendor bills that aren't for a PO (src/lib/vendor-bills.ts)
 * - crew pay: sub payouts the PM finalized, or what the rate sheet says the sub should get until then (estimate)
 * - commission: the rep payout the PM finalized, or the rep's rate × the contract less deductions until then (estimate),
 *   plus the month-end true-up
 * - GoodLeap fee: the dealer fee % × the amount financed (financed deals only).
 * - other expenses: anything typed on the job page's Profit card (JobExpense rows).
 */
export async function profitRows(jobs: Prisma.JobGetPayload<{ select: typeof profitSelect }>[]): Promise<ProfitRow[]> {
  const ids = jobs.map((j) => j.id);
  if (!ids.length) return [];
  const [reps, subs, loans, mats, exps] = await Promise.all([repRows(ids), subRows(ids),
    db.financingLoan.findMany({ where: { jobId: { in: ids } }, select: { jobId: true, amount: true } }), jobMaterials(ids),
    db.jobExpense.findMany({ where: { jobId: { in: ids } }, select: { id: true, jobId: true, jobberId: true, title: true, total: true, date: true, createdAt: true }, orderBy: { createdAt: "asc" } })]);
  return jobs.filter((j) => j.quote?.contract).map((j) => {
    const c = j.quote!.contract!;
    // Signed change orders add to the price (their materials, crew pay and commission are in the numbers below too).
    const price = r2(Number(c.total) + j.changeOrders.reduce((s, co) => s + Number(co.total), 0)), notes: string[] = [];
    const m = mats.get(j.id)!;
    const materials = m.materials;
    if (!m.poCount && !m.billCount) notes.push("No purchase orders or vendor bills");
    else if (m.estimatedPos) notes.push(m.zeroCostPos ? "A PO line has no cost" : `${m.estimatedPos === 1 ? "A PO has" : `${m.estimatedPos} POs have`} no approved vendor bill yet`);
    if (m.waiting) notes.push(`${m.waiting} vendor bill${m.waiting === 1 ? "" : "s"} to check`);
    const materialsFinal = (m.poCount > 0 || m.billCount > 0) && !m.estimatedPos && !m.waiting;
    const mySubs = subs.filter((s) => s.job.id === j.id);
    const crewPay = sum(mySubs, (s) => (s.payout ? Number(s.payout.amount) : s.expected - s.dedTotal));
    const crewFinal = mySubs.length > 0 && mySubs.every((s) => s.payout);
    if (!mySubs.length) notes.push("No sub crew on the job");
    else if (!crewFinal) notes.push("Crew pay not finalized");
    const rep = reps.find((r) => r.job.id === j.id);
    // A finalized commission plus its month-end true-up, once that's known.
    const up = rep?.trueUp ?? null, upOpen = !!up && (up.state === "pending" || up.state === "owed");
    const commission = rep ? (rep.payout ? r2(Number(rep.payout.amount) + (up?.amount ?? 0)) : rep.forfeited ? 0 : r2(rep.commission - rep.dedTotal)) : 0;
    const commissionFinal = !!rep && (rep.forfeited || (!!rep.payout && !upOpen));
    if (!rep) notes.push("No rep on the deal");
    else if (!rep.payout && !rep.forfeited) notes.push("Commission not finalized");
    else if (upOpen && !rep.forfeited) notes.push(up!.state === "owed" ? "Commission true-up not finalized" : "Commission may get a true-up at month end");
    const financed = c.paymentMethod === "financing";
    const paidFee = rep?.payout?.details && typeof rep.payout.details === "object" ? (rep.payout.details as { feePct?: number }).feePct : undefined;
    const feePct = financed ? (typeof paidFee === "number" ? paidFee : rep?.feePct ?? null) : 0;
    const loan = loans.find((l) => l.jobId === j.id);
    const financedAmount = loan?.amount ? Number(loan.amount) : price - Number(c.depositAmount);
    const fee = feePct ? r2((feePct / 100) * financedAmount) : 0;
    if (financed && feePct === null) notes.push("GoodLeap fee not entered, so none counted");
    const expenses = exps.filter((e) => e.jobId === j.id).map((e) => ({ id: e.id, title: e.title, total: Number(e.total), date: e.date ?? e.createdAt, fromJobber: !!e.jobberId }));
    const other = sum(expenses, (e) => e.total);
    const cost = r2(materials + crewPay + commission + fee + other);
    return { id: j.id, number: j.number, customer: j.customer.displayName, title: j.title, completedAt: j.completedAt, price, materials, poCount: m.poCount, materialsFinal,
      billed: m.billed, billCount: m.billCount, crewPay, crewFinal,
      subs: mySubs.map((s) => ({ crew: s.crew, expected: s.expected, dedTotal: s.dedTotal, paid: s.payout ? Number(s.payout.amount) : null, unpaid: s.unpaid,
        lines: s.lines.map((l) => ({ name: l.name, quantity: l.quantity, unit: l.unit, rate: l.rate ?? 0, expected: l.expected, service: l.service })) })), commission, commissionFinal, feePct, fee, financed,
      feeLocked: typeof paidFee === "number", feePlan: rep?.plan ?? null, lender: rep?.lender ?? "GoodLeap", financedAmount: r2(financedAmount), expenses, other, cost, profit: r2(price - cost), margin: pct(price - cost, price), notes };
  });
}

/** Jobs finished in the period. */
export async function profitReport(p: ReportPeriod) {
  const jobs = await db.job.findMany({
    where: { ...realJob, completedAt: p.span, NOT: { stage: { is: { key: "cancelled" } } }, quote: { contract: { status: "signed" } } },
    select: profitSelect, orderBy: { completedAt: "desc" },
  });
  const rows = await profitRows(jobs);
  const t = { price: sum(rows, (r) => r.price), materials: sum(rows, (r) => r.materials), crewPay: sum(rows, (r) => r.crewPay), commission: sum(rows, (r) => r.commission), fee: sum(rows, (r) => r.fee), other: sum(rows, (r) => r.other), cost: sum(rows, (r) => r.cost), profit: sum(rows, (r) => r.profit) };
  return { rows, total: { ...t, margin: pct(t.profit, t.price) }, estimates: rows.filter((r) => r.notes.length).length };
}

/** One job's profit and loss, finished or not (the job page's Profit card). Null when the job has no signed contract. */
export async function jobProfit(jobId: string): Promise<ProfitRow | null> {
  const job = await db.job.findFirst({ where: { id: jobId, quote: { contract: { status: "signed" } } }, select: profitSelect });
  return job ? (await profitRows([job]))[0] ?? null : null;
}

// ───────────── Reviews (NiceJob) ─────────────

export type ReviewRepRow = { id: string | null; name: string; sent: number; received: number; avg: number | null; five: number; rate: number };
export type ReviewMonth = { month: string; sent: number; received: number; avg: number | null; five: number; rate: number };

/**
 * Google review requests sent to NiceJob (src/lib/reviews.ts) and the reviews NiceJob sends back (src/lib/review-posts.ts).
 * Sent = handed to NiceJob in the period (tests left out). Received = reviews left in the period, any star count.
 * Response rate = received ÷ sent in the same period (a review can come in a few days after its request).
 */
export async function reviewsReport(p: ReportPeriod) {
  const [sentRows, notSent, reviews] = await Promise.all([
    db.reviewRequest.findMany({ where: { status: "sent", test: false, sentAt: p.span }, select: { sentAt: true,
      job: { select: { opportunity: { select: { ownerId: true } }, quote: { select: { opportunity: { select: { ownerId: true } } } } } } } }),
    db.reviewRequest.groupBy({ by: ["status"], where: { test: false, status: { in: ["blocked", "skipped", "expired", "failed"] }, createdAt: p.span }, _count: true }),
    db.review.findMany({ where: { reviewedAt: p.span }, orderBy: { reviewedAt: "desc" }, select: { id: true, rating: true, reviewerName: true, text: true, source: true, reviewedAt: true, repId: true,
      customer: { select: { id: true, displayName: true } }, job: { select: { id: true, number: true } } } }),
  ]);
  const avg = (xs: { rating: number }[]) => (xs.length ? Math.round((xs.reduce((a, x) => a + x.rating, 0) / xs.length) * 10) / 10 : null);
  const repOf = (r: (typeof sentRows)[number]) => r.job?.opportunity?.ownerId ?? r.job?.quote?.opportunity?.ownerId ?? null;
  const repIds = [...new Set([...sentRows.map(repOf), ...reviews.map((r) => r.repId)].filter((x): x is string => !!x))];
  const users = await db.user.findMany({ where: { id: { in: repIds } }, select: { id: true, name: true } });
  const rows: ReviewRepRow[] = [...repIds, null].map((id) => {
    const sent = sentRows.filter((r) => repOf(r) === id).length, got = reviews.filter((r) => r.repId === id);
    return { id, name: id ? users.find((u) => u.id === id)?.name ?? "Former user" : "No rep / not matched", sent, received: got.length, avg: avg(got), five: got.filter((r) => r.rating === 5).length, rate: pct(got.length, sent) };
  }).filter((r) => r.sent || r.received).sort((a, b) => (a.id === null ? 1 : b.id === null ? -1 : b.received - a.received || b.sent - a.sent));
  const earliest = [...sentRows.map((r) => r.sentAt!), ...reviews.map((r) => r.reviewedAt)].sort((a, b) => +a - +b)[0];
  const months: ReviewMonth[] = monthsIn(p, earliest).map((month) => {
    const sent = sentRows.filter((r) => azMonth(r.sentAt!) === month).length, got = reviews.filter((r) => azMonth(r.reviewedAt) === month);
    return { month, sent, received: got.length, avg: avg(got), five: got.filter((r) => r.rating === 5).length, rate: pct(got.length, sent) };
  });
  const sources = [...new Set(reviews.map((r) => r.source ?? "Unknown"))].map((s) => ({ source: s, count: reviews.filter((r) => (r.source ?? "Unknown") === s).length })).sort((a, b) => b.count - a.count);
  const starsCount = [5, 4, 3, 2, 1].map((n) => ({ stars: n, count: reviews.filter((r) => r.rating === n).length }));
  const ns = (k: string) => notSent.find((x) => x.status === k)?._count ?? 0;
  return {
    total: { sent: sentRows.length, received: reviews.length, avg: avg(reviews), five: reviews.filter((r) => r.rating === 5).length, rate: pct(reviews.length, sentRows.length) },
    notSent: { switchedOff: ns("blocked"), skipped: ns("skipped"), expired: ns("expired") + ns("failed") },
    rows, months, sources, stars: starsCount, recent: reviews.slice(0, 15),
  };
}
