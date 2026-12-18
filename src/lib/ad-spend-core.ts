/**
 * Synced ad spend in reports (David 2026-12-16, plan "Accurate cost per lead from Meta and Google"): the rules, with no
 * database, so they can be tested on their own (tests/ad-spend.test.ts). Loading is in src/lib/ad-spend.ts.
 *
 * - A month uses the synced Google spend for a source only when every day of it (up to yesterday, for the current month)
 *   was pulled by a sync that fully worked, LSA leads included. Any gap (a failed pull, the sync off, a disconnect) and
 *   the month uses what the office typed. Never both, so nothing is counted twice.
 * - Each LSA lead is tied to at most one deal and each deal to at most one LSA lead. Only deals marked Google LSA get an
 *   LSA cost; anything ambiguous is shown as uncertain / unmatched with no cost rather than guessed (David 2026-12-17).
 * - LSA cost is always an AVERAGE: Google doesn't give the price of each LSA lead (only whether it was charged and
 *   whether it was credited back). Average = LSA spend in the month ÷ leads Google charged that month.
 * - Spend totals are Google's own number (metrics.cost_micros) and are never reduced by credits. Google's docs don't say
 *   whether that number already takes out credited leads (David asked 2026-12-17 to check; checked, not documented), so
 *   credits are shown apart as an ESTIMATE (credited leads × the month's average), never subtracted from spend.
 */

import { ARIZONA, isValidZone, zoneMatchesArizona } from "./google-ads-core";

const r2 = (v: number) => Math.round(v * 100) / 100;
/** Down to the cent, so per-lead shares never add up to more than the spend they come from. */
export const floor2 = (v: number) => Math.floor(v * 100 + 1e-6) / 100;

/** Days (YYYY-MM-DD, both ends included) that a fully successful sync pulled. */
export type DayRange = { from: string; to: string };

const DAY_MS = 86_400_000;
const dayNum = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY_MS;
const numDay = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => numDay(dayNum(d) + n);
const lastDayOf = (month: string) => { const [y, m] = month.split("-").map(Number); return numDay(Date.UTC(y, m, 1) / DAY_MS - 1); };

/** Adds a synced window to the list, merging ranges that overlap or touch. Sorted by start. */
export function addRange(ranges: DayRange[] | null | undefined, r: DayRange): DayRange[] {
  const all = [...(ranges ?? []), r].filter((x) => x.from && x.to && x.from <= x.to).sort((a, b) => a.from.localeCompare(b.from));
  const out: DayRange[] = [];
  for (const x of all) {
    const last = out[out.length - 1];
    if (last && dayNum(x.from) <= dayNum(last.to) + 1) { if (x.to > last.to) last.to = x.to; }
    else out.push({ ...x });
  }
  return out;
}

/**
 * The days a successful pull can count as synced: its window up to YESTERDAY. The pull runs early in the morning, so
 * "today" holds only a few hours; it is pulled in full by the next night's run. null when nothing is complete yet.
 */
export function completeDays(w: DayRange): DayRange | null {
  const to = addDays(w.to, -1);
  return w.from <= to ? { from: w.from, to } : null;
}

/** True when a "Google has no LSA lead" statement can be made for this deal day (see noRecordSpan). */
export const matchWindowSynced = (ranges: DayRange[] | null | undefined, day: string, today: string) => noRecordSpan(ranges, day, today) !== null;

/**
 * The exact days a "Google has no LSA lead" statement may name for a deal day, or null when no such statement can be
 * made. Condition: ONE fully synced range (no gaps) holds every day from 14 days before the deal day to the earlier of
 * 14 days after it and YESTERDAY (today is never fully pulled). The named range is exactly that span, so it never
 * includes a gap, today or a future day. partial = the 14 days after aren't all in the past and pulled yet.
 */
export function noRecordSpan(ranges: DayRange[] | null | undefined, day: string, today: string): { from: string; to: string; partial: boolean } | null {
  const from = addDays(day, -LSA_MATCH_DAYS), full = addDays(day, LSA_MATCH_DAYS), yesterday = addDays(today, -1);
  if (day > yesterday) return null;
  const r = (ranges ?? []).find((x) => x.from <= from && x.to >= day);
  if (!r) return null;
  const to = [full, r.to, yesterday].sort()[0];
  return { from, to, partial: to < full };
}

const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** The wording for a Google LSA deal with no LSA lead: always names the days checked, never "within 14 days" unbounded. */
export function noRecordLabel(span: { from: string; to: string; partial: boolean } | null) {
  if (!span) return "Marked Google LSA, but Google's LSA leads around this day weren't all pulled, so no cost";
  return `Marked Google LSA, but Google has no LSA lead for this customer from ${shortDay(span.from)} to ${shortDay(span.to)}`
    + (span.partial ? " (days after that aren't pulled yet, so a lead may still show up)" : "") + ", so no cost";
}

/** True when one synced range holds every day from `from` to `to`. */
export const daysCovered = (ranges: DayRange[] | null | undefined, from: string, to: string) => (ranges ?? []).some((r) => r.from <= from && r.to >= to);

/**
 * "2026-12" is covered when every day of it was synced with no gap: the whole month, or for the current month the 1st
 * up to yesterday (today, in the account's time zone, isn't over and the nightly pull may not have run yet).
 */
export function monthCovered(ranges: DayRange[] | null | undefined, month: string, today: string) {
  const first = `${month}-01`;
  if (first > today) return false;
  const yesterday = addDays(today, -1);
  const end = [lastDayOf(month), yesterday].sort()[0];
  return daysCovered(ranges, first, end < first ? first : end);
}

export type LsaMonth = { cost: number; charged: number; credited: number; avg: number | null; estCredits: number };

/**
 * One month of LSA: Google's spend for it and the LSA leads it charged / credited (by the day the lead came in).
 * avg = cost ÷ charged. estCredits = credited × avg, an estimate for display only: it is never taken off cost.
 */
export function lsaMonth(cost: number, leads: { charged: boolean; creditState: string | null }[]): LsaMonth {
  const charged = leads.filter((l) => l.charged).length;
  const credited = leads.filter((l) => l.charged && l.creditState === "CREDITED").length;
  // No LSA spend on record with charged leads means the spend is missing (or filed under another campaign), not that
  // the leads were free: no average rather than a known $0.
  const avg = charged && cost > 0 ? floor2(cost / charged) : null;
  const estCredits = avg !== null ? r2(Math.min(cost, credited * avg)) : 0;
  return { cost: r2(cost), charged, credited, avg, estCredits };
}

export type CostBasis = "lsa_avg" | "lsa_credited" | "lsa_not_charged" | "lsa_no_avg" | "lsa_uncertain" | "lsa_no_record" | "campaign_avg" | "source_avg" | "source_rest" | "source_spent" | "none";
export const BASIS_LABEL: Record<CostBasis, string> = {
  lsa_avg: "LSA average for the month",
  lsa_credited: "Credited back by Google",
  lsa_not_charged: "Google didn't charge",
  lsa_no_avg: "LSA lead, but that month isn't fully synced from Google, so no average",
  lsa_uncertain: "Uncertain: can't tell which LSA lead this is, so no cost",
  lsa_no_record: "Marked Google LSA, but Google has no LSA lead for this customer in the days checked, so no cost",
  campaign_avg: "Campaign average for the month",
  source_avg: "Source average for the period",
  source_rest: "Share of the source's spend left after its campaign- and LSA-matched leads",
  source_spent: "The source's spend is already shared by its campaign- and LSA-matched leads, so no cost",
  none: "No spend recorded",
};

/**
 * What one lead cost, and how that was worked out. Order:
 *  1. An LSA lead found in Google's records: $0 if not charged or credited back, else the month's LSA average.
 *  2. A lead whose campaign matches a synced campaign: that campaign's spend that month ÷ its RyzeOS leads that month.
 *  3. Otherwise the source's spend for the period ÷ its RyzeOS leads (what Lead sources shows as "Per lead").
 */
export function leadCost(o: {
  lsa?: { charged: boolean; creditState: string | null } | null;
  lsaAvg?: number | null;
  campaign?: { spend: number; leads: number } | null;
  sourceAvg?: number | null;
}): { cost: number | null; basis: CostBasis } {
  if (o.lsa) {
    if (!o.lsa.charged) return { cost: 0, basis: "lsa_not_charged" };
    if (o.lsa.creditState === "CREDITED") return { cost: 0, basis: "lsa_credited" };
    if (o.lsaAvg !== null && o.lsaAvg !== undefined) return { cost: o.lsaAvg, basis: "lsa_avg" };
    return { cost: null, basis: "lsa_no_avg" };
  }
  if (o.campaign && o.campaign.leads > 0 && o.campaign.spend > 0) return { cost: floor2(o.campaign.spend / o.campaign.leads), basis: "campaign_avg" };
  if (o.sourceAvg !== null && o.sourceAvg !== undefined) return { cost: r2(o.sourceAvg), basis: "source_avg" };
  return { cost: null, basis: "none" };
}

/** Campaign names are matched loosely: case, spaces and punctuation don't matter. */
export const campaignKey = (v: string | null | undefined) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** A lead's campaign text can hold "campaign / ad set / ad"; it matches a synced campaign when either key equals or starts with the other. */
export function campaignMatches(leadCampaign: string | null | undefined, syncedName: string) {
  const a = campaignKey(leadCampaign), b = campaignKey(syncedName);
  return !!a && !!b && (a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `));
}

// ───────────── Matching Google's LSA leads to RyzeOS deals ─────────────

/** How close (either way) an LSA lead and a deal for the same customer must be to count as the same enquiry. */
export const LSA_MATCH_DAYS = 14;

/** A lead source that means Google Local Services Ads. */
export const isLsaSourceName = (name: string | null | undefined) => /\blsa\b|local service/i.test(String(name ?? ""));

export type LsaCandidate = { id: string; customerId: string | null; receivedAt: Date };
/** source: "lsa" = marked Google LSA, "none" = no source picked, "other" = any other source (name kept for the reason). */
export type DealCandidate = { id: string; customerId: string; createdAt: Date; source: "lsa" | "none" | "other"; sourceName?: string | null };

export type DealLsa =
  | { status: "matched"; leadId: string }
  | { status: "uncertain"; reason: string }
  | { status: "no_record" }
  | { status: "none" };
export type LeadMatch = { status: "matched"; dealId: string } | { status: "unmatched"; reason: string };

export const UNMATCHED = {
  noCustomer: "No RyzeOS customer has this phone number",
  manyCustomers: "This phone number belongs to more than one RyzeOS customer",
  noDeal: `Customer has no deal within ${LSA_MATCH_DAYS} days of this lead`,
  noSource: "The customer's deal has no source picked",
  otherSource: (n: string) => `The customer's deal is marked ${n}, not Google LSA`,
  manyDeals: "More than one deal could be this lead",
  manyLeads: "More than one LSA lead could be the same deal",
  noSourceToo: "A deal with no source picked could also be this lead",
} as const;

/**
 * Ties each Google LSA lead to at most one deal, and each deal to at most one lead. A pair is matched only when it is
 * the ONLY possible pair both ways: same customer (by phone), within LSA_MATCH_DAYS, and the deal is marked Google LSA.
 * Everything else is left unmatched with a reason; nothing is guessed.
 *
 * Deals come back as: matched; uncertain (an LSA lead could be this deal but it isn't one-to-one, or the deal has no
 * source picked); no_record (marked Google LSA, no LSA lead anywhere near it, only when the deal's day was synced, so
 * the record would be there); none (not an LSA question).
 */
export function matchLsaLeads(leads: LsaCandidate[], deals: DealCandidate[], dealDaySynced: (d: DealCandidate) => boolean = () => true) {
  // Calendar days in Arizona (not 24-hour blocks), so "14 days" means the same thing on either side of any clock change.
  const dayOf = new Map<Date, number>();
  const dn = (d: Date) => { let v = dayOf.get(d); if (v === undefined) { v = dayNum(arizonaDay(d)); dayOf.set(d, v); } return v; };
  const near = (l: LsaCandidate, d: DealCandidate) => !!l.customerId && l.customerId === d.customerId && Math.abs(dn(l.receivedAt) - dn(d.createdAt)) <= LSA_MATCH_DAYS;
  const dealsOf = new Map(leads.map((l) => [l.id, deals.filter((d) => near(l, d))]));
  const leadsOf = new Map(deals.map((d) => [d.id, leads.filter((l) => near(l, d))]));

  const byLead = new Map<string, LeadMatch>();
  const byDeal = new Map<string, DealLsa>();
  for (const l of leads) {
    const all = dealsOf.get(l.id)!;
    const lsa = all.filter((d) => d.source === "lsa");
    if (!l.customerId) byLead.set(l.id, { status: "unmatched", reason: UNMATCHED.noCustomer });
    else if (!all.length) byLead.set(l.id, { status: "unmatched", reason: UNMATCHED.noDeal });
    else if (lsa.length > 1) byLead.set(l.id, { status: "unmatched", reason: UNMATCHED.manyDeals });
    else if (lsa.length === 1 && all.some((d) => d.source === "none")) byLead.set(l.id, { status: "unmatched", reason: UNMATCHED.noSourceToo });
    else if (lsa.length === 1 && leadsOf.get(lsa[0].id)!.length > 1) byLead.set(l.id, { status: "unmatched", reason: UNMATCHED.manyLeads });
    else if (lsa.length === 1) byLead.set(l.id, { status: "matched", dealId: lsa[0].id });
    else if (all.some((d) => d.source === "none")) byLead.set(l.id, { status: "unmatched", reason: UNMATCHED.noSource });
    else byLead.set(l.id, { status: "unmatched", reason: UNMATCHED.otherSource(all.find((d) => d.sourceName)?.sourceName ?? "another source") });
  }
  for (const d of deals) {
    const mine = leadsOf.get(d.id)!;
    const matched = mine.find((l) => { const m = byLead.get(l.id); return m?.status === "matched" && m.dealId === d.id; });
    if (d.source === "lsa") {
      if (matched) byDeal.set(d.id, { status: "matched", leadId: matched.id });
      else if (mine.length > 1) byDeal.set(d.id, { status: "uncertain", reason: UNMATCHED.manyLeads });
      else if (mine.length === 1) { const m = byLead.get(mine[0].id); byDeal.set(d.id, { status: "uncertain", reason: m?.status === "unmatched" ? m.reason : UNMATCHED.manyDeals }); }
      else byDeal.set(d.id, dealDaySynced(d) ? { status: "no_record" } : { status: "none" });
    } else if (d.source === "none" && mine.length) byDeal.set(d.id, { status: "uncertain", reason: "No source picked, but a Google LSA lead came in for this customer around then" });
    else byDeal.set(d.id, { status: "none" });
  }
  return { byLead, byDeal };
}

/**
 * Report months that start after Google syncing began but still aren't covered: a pull failed, the sync was off or
 * Google was disconnected for some of their days. They use the typed spend, and the report says so.
 */
export function gapMonths(months: string[], ranges: DayRange[] | null | undefined, today: string) {
  const first = ranges?.[0]?.from;
  if (!first) return [];
  return months.filter((m) => `${m}-01` >= first && `${m}-01` <= today && !monthCovered(ranges, m, today));
}

// ───────────── One source's spend, shared without counting any dollar twice ─────────────

const ASSIGNED: CostBasis[] = ["lsa_avg", "lsa_credited", "lsa_not_charged", "campaign_avg"];
const HELD: CostBasis[] = ["lsa_uncertain", "lsa_no_record", "lsa_no_avg"];

/**
 * The leads of ONE source in a report, after their LSA / campaign costs are set. Leads still at "none" share only what
 * is LEFT of the source's spend once the campaign- and LSA-matched leads have taken theirs (David 2026-12-17: the same
 * dollars must never be counted twice). Uncertain LSA leads take part in the split but get no cost, so their share
 * isn't pushed onto the others. Shares are rounded down to the cent, so the rows never add up to more than the spend.
 * Nothing left (or no spend) = no cost, never $0.
 */
export function shareSourceSpend<T extends { cost: number | null; basis: CostBasis }>(total: number | null | undefined, rows: T[]): T[] {
  const pending = rows.filter((r) => r.basis === "none").length;
  if (!pending || !total || total <= 0) return rows;
  const assigned = rows.filter((r) => ASSIGNED.includes(r.basis)).reduce((a, r) => a + (r.cost ?? 0), 0);
  const held = rows.filter((r) => HELD.includes(r.basis)).length;
  const left = total - assigned;
  if (left < 0.01) return rows.map((r) => r.basis === "none" ? { ...r, cost: null, basis: "source_spent" as CostBasis } : r);
  const each = floor2(left / (pending + held));
  if (each <= 0) return rows.map((r) => r.basis === "none" ? { ...r, cost: null, basis: "source_spent" as CostBasis } : r);
  const basis: CostBasis = assigned > 0 ? "source_rest" : "source_avg";
  return rows.map((r) => r.basis === "none" ? { ...r, cost: each, basis } : r);
}

// ───────────── Google's account time zone vs Arizona report days ─────────────

/** The calendar day (YYYY-MM-DD) in Arizona. */
export const arizonaDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: ARIZONA, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/**
 * Whether Google's numbers can be used for a report covering these months (Arizona days). Google gives spend and LSA
 * lead times in the ACCOUNT's time zone (customer.time_zone), so they only line up exactly with Arizona report days
 * when that zone keeps Arizona's clock for the whole period. Anything else (not saved yet, not read from Google, not
 * a real zone, or a zone that differs from Arizona at any time in the period) = Google figures unavailable, with why.
 */
export function googleZoneStatus(tz: string | null | undefined, from: string | null | undefined, months: string[]): { ok: true } | { ok: false; reason: string } {
  if (!tz) return { ok: false, reason: "RyzeOS doesn't have the Google Ads account's time zone yet (it's read on the next pull)" };
  if (from !== "google") return { ok: false, reason: "The Google Ads account's time zone saved in RyzeOS wasn't confirmed by Google; it's re-read on the next pull" };
  if (!isValidZone(tz)) return { ok: false, reason: `The Google Ads account's time zone "${tz}" isn't a time zone RyzeOS recognises` };
  if (!months.length) return { ok: true };
  const sorted = [...months].sort();
  const [y, m] = sorted[sorted.length - 1].split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  if (!zoneMatchesArizona(tz, `${sorted[0]}-01`, lastDay))
    return { ok: false, reason: `The Google Ads account is set to ${tz}, which doesn't keep Arizona time for this whole period, so its days don't line up with the report's Arizona days` };
  return { ok: true };
}
