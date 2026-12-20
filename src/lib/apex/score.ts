/**
 * Apex weekly scorecard math (Apex sales director manual v1.0, 2026-12-19; David approved the framework 2026-12-20).
 * Pure functions, no database, so tests/apex.test.ts can check every boundary from the engineering handoff.
 *
 *  - 70 production points: revenue 30, close rate 25, average ticket 15. Each measure lands in a band; the band gives a
 *    fraction of the points (0 / 60 / 80 / 90 / 100%). Thresholds are inclusive lower bounds on the exact value, before any
 *    rounding for display.
 *  - 30 accountability points: follow-up 10, punctuality 5, On My Way 5, debrief 5, MOD 5. Each is a compliance fraction
 *    times its points (punctuality is 5 × min(1, on-time ÷ 0.95)). A category with genuinely no events is "inapplicable" and
 *    the earned points are scaled by 30 ÷ applicable maximum. A category whose data is missing is "unknown": that never
 *    counts as zero events, and it makes the whole score provisional.
 *  - Close rate needs 10 completed sits and average ticket 7 sales to be official. A provisional score shows points earned out
 *    of the points that could be measured and is left out of rankings and PIPs.
 */

export const POLICY_VERSION = "apex-v1.0 (2026-12-19)";

export type Band = "unacceptable" | "needs_improvement" | "meets" | "exceeds" | "elite";
export const BAND_LABEL: Record<Band, string> = { unacceptable: "Unacceptable", needs_improvement: "Needs improvement", meets: "Meets", exceeds: "Exceeds", elite: "Elite" };
const BAND_FRACTION: Record<Band, number> = { unacceptable: 0, needs_improvement: 0.6, meets: 0.8, exceeds: 0.9, elite: 1 };

/**
 * Lower bounds for needs improvement / meets / exceeds / elite. The needs-improvement bounds for close rate (20%) and ticket
 * ($8K) are the package's *working* values: David also said 25% and $10K, open decision #1. Change them here only.
 */
export const PRODUCTION = {
  revenue: { points: 30, bounds: [150_000, 200_000, 300_000, 350_000], provisionalBound: false },
  closeRate: { points: 25, bounds: [20, 30, 40, 45], provisionalBound: true },
  avgTicket: { points: 15, bounds: [8_000, 14_000, 17_000, 20_000], provisionalBound: true },
} as const;
export type ProductionKey = keyof typeof PRODUCTION;

export const MIN_SITS = 10;
export const MIN_SALES = 7;

export function bandFor(value: number, bounds: readonly number[]): Band {
  if (value >= bounds[3]) return "elite";
  if (value >= bounds[2]) return "exceeds";
  if (value >= bounds[1]) return "meets";
  if (value >= bounds[0]) return "needs_improvement";
  return "unacceptable";
}
export const productionPoints = (key: ProductionKey, value: number) => {
  const band = bandFor(value, PRODUCTION[key].bounds);
  return { band, points: PRODUCTION[key].points * BAND_FRACTION[band] };
};

// ── Accountability ──────────────────────────────────────────────────────────────────────────────────────────────

export const ACCOUNTABILITY = {
  followUp: { points: 10, label: "Follow-up" },
  punctuality: { points: 5, label: "Punctuality" },
  onMyWay: { points: 5, label: "On My Way" },
  debrief: { points: 5, label: "Debrief" },
  mod: { points: 5, label: "MOD" },
} as const;
export type AccKey = keyof typeof ACCOUNTABILITY;
export const ACC_KEYS = Object.keys(ACCOUNTABILITY) as AccKey[];
export const ACC_MAX = 30;

/** Compliant ÷ required. `required: null` = the data isn't available (unknown); `required: 0` = genuinely no events. */
export type Ratio = { done: number; required: number | null; note?: string };
export type AccResult = { key: AccKey; status: "scored" | "inapplicable" | "unknown"; fraction: number | null; points: number | null; max: number; ratio: Ratio };

export function accountabilityCategory(key: AccKey, r: Ratio): AccResult {
  const max = ACCOUNTABILITY[key].points;
  if (r.required == null) return { key, status: "unknown", fraction: null, points: null, max, ratio: r };
  if (r.required === 0) return { key, status: "inapplicable", fraction: null, points: null, max, ratio: r };
  const fraction = Math.min(1, Math.max(0, r.done / r.required));
  const points = key === "punctuality" ? max * Math.min(1, fraction / 0.95) : max * fraction;
  return { key, status: "scored", fraction, points, max, ratio: r };
}

/** Earned accountability points out of 30, with the inapplicable-category redistribution. null while any category is unknown. */
export function accountabilityTotal(cats: AccResult[]) {
  const scored = cats.filter((c) => c.status === "scored");
  const earned = scored.reduce((a, c) => a + (c.points ?? 0), 0);
  const applicableMax = scored.reduce((a, c) => a + c.max, 0);
  const unknown = cats.filter((c) => c.status === "unknown").map((c) => c.key);
  const official = unknown.length ? null : applicableMax ? (earned * ACC_MAX) / applicableMax : ACC_MAX;
  return { earned, applicableMax, unknown, official };
}

// ── Whole score ─────────────────────────────────────────────────────────────────────────────────────────────────

export type ScoreClass = "unacceptable" | "needs_improvement" | "meets" | "exceeds" | "elite";
export const CLASS_LABEL: Record<ScoreClass, string> = {
  unacceptable: "Unacceptable", needs_improvement: "Needs improvement", meets: "Meets expectations", exceeds: "Exceeds expectations", elite: "Elite" };
export function classFor(total: number): ScoreClass {
  if (total >= 95) return "elite";
  if (total >= 90) return "exceeds";
  if (total >= 80) return "meets";
  if (total >= 70) return "needs_improvement";
  return "unacceptable";
}

export type RepInputs = {
  revenue: number; sales: number; avgTicket: number;
  /** Won appointments ÷ every scheduled appointment (cancellations and no-shows included, reschedule chains once). */
  won: number; scheduled: number; sits: number;
  followUp: Ratio; punctuality: Ratio; onMyWay: Ratio; debrief: Ratio; mod: Ratio;
};

export type ProductionLine = { key: ProductionKey; value: number; band: Band; points: number; max: number; measurable: boolean; why?: string };

export type Scorecard = {
  production: ProductionLine[];
  accountability: AccResult[];
  accountabilityPoints: number | null;
  /** Official total (0–100) or null when provisional. */
  total: number | null;
  /** Points earned out of measurable points, for the provisional label. */
  earned: number; measurable: number;
  provisional: boolean; missing: string[];
  scoreClass: ScoreClass | null;
  closeRate: number;
};

export function scorecard(i: RepInputs): Scorecard {
  const closeRate = i.scheduled ? (i.won / i.scheduled) * 100 : 0;
  const missing: string[] = [];
  const rev = productionPoints("revenue", i.revenue);
  const cr = productionPoints("closeRate", closeRate);
  const at = productionPoints("avgTicket", i.avgTicket);
  const crOk = i.sits >= MIN_SITS, atOk = i.sales >= MIN_SALES;
  if (!crOk) missing.push(`${MIN_SITS} completed sits for close rate (has ${i.sits})`);
  if (!atOk) missing.push(`${MIN_SALES} sales for average ticket (has ${i.sales})`);
  const production: ProductionLine[] = [
    { key: "revenue", value: i.revenue, ...rev, max: 30, measurable: true },
    { key: "closeRate", value: closeRate, ...cr, max: 25, measurable: crOk, why: crOk ? undefined : `needs ${MIN_SITS} sits` },
    { key: "avgTicket", value: i.avgTicket, ...at, max: 15, measurable: atOk, why: atOk ? undefined : `needs ${MIN_SALES} sales` },
  ];
  const accountability = ACC_KEYS.map((k) => accountabilityCategory(k, i[k]));
  const acc = accountabilityTotal(accountability);
  for (const k of acc.unknown) missing.push(`${ACCOUNTABILITY[k].label} data isn't recorded yet${i[k].note ? ` (${i[k].note})` : ""}`);
  const provisional = missing.length > 0;
  const prodEarned = production.filter((p) => p.measurable).reduce((a, p) => a + p.points, 0);
  const prodMeasurable = production.filter((p) => p.measurable).reduce((a, p) => a + p.max, 0);
  const total = provisional ? null : prodEarned + (acc.official ?? 0);
  return {
    production, accountability, accountabilityPoints: acc.official,
    total, earned: prodEarned + acc.earned, measurable: prodMeasurable + acc.applicableMax,
    provisional, missing, scoreClass: total == null ? null : classFor(total), closeRate,
  };
}

/** Rounded for display only; comparisons always use the exact values above. */
export const show = (n: number, digits = 1) => Math.round(n * 10 ** digits) / 10 ** digits;

// ── Exception rules (Apex manual, exception table) ──────────────────────────────────────────────────────────────

/** Rep-authorized discounts on MORE than half of at least 7 sold jobs. Manager/Owner-approved discounts aren't in the numerator. */
export function discountFrequencyFlag(soldJobs: number, repDiscounted: number) {
  return soldJobs >= MIN_SALES && repDiscounted * 2 > soldJobs;
}

/**
 * Who has to approve a discount (shared rules, approval ladder): rep through 10% inclusive, MOD above 10% through 15%,
 * Owner or Super Admin above 15%. Carter needs explicit approval for every concession. Exact percent, no rounding.
 * Note: RyzeOS today enforces one limit (Settings › quotes.discountApprovalPercent = 10%, any role with Quotes › Approve).
 */
export type Approver = "rep" | "mod" | "owner_or_super_admin";
export function approverFor(percent: number, actor: "rep" | "carter" = "rep"): Approver {
  if (percent > 15) return "owner_or_super_admin";
  if (percent > 10) return "mod";
  return actor === "carter" && percent > 0 ? "mod" : "rep";
}

export const CLOSE_RATE_ALERT = 30;
export const CLOSE_RATE_ESCALATE = 20;
export const TICKET_ALERT = 14_000;
export const PUNCTUALITY_ALERT = 0.95;
export const OMW_MISSES_ESCALATE = 2;
