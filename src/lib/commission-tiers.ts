/**
 * Tiered rep commission and the month-end true-up (signed "Sales Commission Structure" addendum; David 2026-12-30).
 *  - A job belongs to the month it was sold (the day its deposit came in), wherever it's installed.
 *  - While that month is open a completed, collected job pays the base rate (8%).
 *  - When the month ends the rep's closing ratio (sales ÷ appointments, cancellations and no-shows left out) sets the rate for
 *    every job sold that month: 20% → 10%, 30% → 11%. A job already paid at the base rate gets the difference (the true-up)
 *    on the next payday; one that finishes later is paid at the full rate in one go. It never goes down: no clawbacks.
 * Pure math, safe on client and server. The database side is src/lib/commission-months.ts.
 */
import { azDay } from "./payday";

const r2 = (v: number) => Math.round(v * 100) / 100;

export type Tier = { from: number; rate: number };

/** "20 | 10" per line = a closing ratio of 20% or more earns 10%. Bad lines are skipped. */
export function parseTiers(text: string): Tier[] {
  return text.split("\n").map((l) => l.replace(/%/g, "").split("|").map((x) => x.trim())).filter((p) => p.length === 2 && p[0] !== "" && p[1] !== "")
    .map(([from, rate]) => ({ from: Number(from), rate: Number(rate) })).filter((t) => t.from >= 0 && t.from <= 100 && t.rate >= 0 && t.rate <= 100)
    .sort((a, b) => a.from - b.from);
}

/** The rate a month earned. Uses the raw counts, so 19.96% never rounds up into the next tier. */
export function rateForMonth(sales: number, sits: number, base: number, tiers: Tier[]): number {
  // Sales but no appointments that month (all sat the month before) can't be a low ratio, so it's the top tier.
  const hit = tiers.filter((t) => (sits > 0 ? sales * 100 >= t.from * sits : sales > 0));
  return Math.max(base, ...hit.map((t) => t.rate));
}

/** 33.3 for 8 of 24; one decimal, cut off instead of rounded so it never shows 20% for a month that missed it. */
export const ratioPct = (sales: number, sits: number) => (sits ? Math.floor((sales * 1000) / sits) / 10 : sales ? 100 : 0);

/** Arizona month of a moment, YYYY-MM. */
export const monthOf = (d: Date) => azDay(d).slice(0, 7);
export const isMonth = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
export function addMonths(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}
/** Midnight to midnight, Arizona time. */
export const monthSpan = (month: string) => ({ gte: new Date(`${month}-01T00:00:00-07:00`), lt: new Date(`${addMonths(month, 1)}-01T00:00:00-07:00`) });
export const monthLabel = (month: string, year = true) =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
/** Months from first through last, oldest first. */
export function monthRange(first: string, last: string) {
  const out: string[] = [];
  for (let m = first; m <= last && out.length < 240; m = addMonths(m, 1)) out.push(m);
  return out;
}

/**
 * Is this sale on the tiers? Only when the rep signed the addendum, the appointment was set on or after that day, and the
 * sale's month is one the tiers cover. Everything else stays on the flat rate.
 */
export const onTiers = (x: { month: string; from: string; signedOn: string | null; apptSetOn: string }) =>
  !!x.signedOn && x.month >= x.from && x.apptSetOn >= x.signedOn;

/** What was kept in Payout.details when the commission was finalized. */
export type PaidDetails = { ratePct?: number; contractTotal?: number; overageTaken?: number; other?: number };

/**
 * The true-up on a commission already finalized at a lower rate: the rate difference × the total it was paid on.
 * Deductions bigger than the first commission (it stops at $0) come off here, so both ways of paying add up the same.
 */
export function trueUpAmount(p: { expected: number; deductions: number; details: PaidDetails }, earnedRate: number, fallbackTotal: number) {
  const total = Number(p.details.contractTotal ?? fallbackTotal);
  const paidRate = Number(p.details.ratePct ?? (total ? (p.expected / total) * 100 : 0));
  const diffPct = r2(earnedRate - paidRate);
  if (!(diffPct > 0)) return { paidRate: r2(paidRate), diffPct: 0, total, gross: 0, carried: 0, amount: 0 };
  const gross = r2(r2((earnedRate / 100) * total) - p.expected);
  const off = p.deductions + Number(p.details.overageTaken ?? 0) + Number(p.details.other ?? 0);
  const carried = Math.min(gross, r2(Math.max(0, off - p.expected)));
  return { paidRate: r2(paidRate), diffPct, total, gross, carried, amount: r2(gross - carried) };
}
