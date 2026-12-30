/**
 * AI Command Center, phase 1 (David 2026-12-18): the pure parts, with no database, so they can be unit tested.
 * - Targets: the goals the verified numbers are judged against, and whether a number is ahead of pace.
 * - Snapshot hash: the same numbers always give the same hash, so a refresh with nothing new stores nothing.
 * - Rules: plain checks that find problems without any AI (margin floor, discounts over the cap, invoices past due,
 *   installs with no purchase order sent, untouched leads, low reviews), and how found problems open and close.
 * Every figure the rules read is worked out by existing RyzeOS code (Reports, leaderboard, payouts); nothing is guessed.
 */
import { createHash } from "node:crypto";

export const AZ = "America/Phoenix";
const DAY = 86_400_000;

// ───────────── Targets ─────────────

export type TargetUnit = "usd" | "pct" | "count";
/** cumulative = builds up over the month (judged against pace); level = a rate judged as it stands. */
export type TargetDef = { key: string; label: string; unit: TargetUnit; kind: "cumulative" | "level"; perRep: boolean; help: string };

export const TARGETS: TargetDef[] = [
  { key: "revenue_month", label: "Sales revenue this month", unit: "usd", kind: "cumulative", perRep: true, help: "Signed contract totals in the month (same rule as the leaderboard)." },
  { key: "sales_month", label: "Sales this month", unit: "count", kind: "cumulative", perRep: true, help: "Signed contracts in the month." },
  { key: "close_rate", label: "Close rate", unit: "pct", kind: "level", perRep: true, help: "Sales ÷ sits, this month." },
  { key: "avg_ticket", label: "Average sale", unit: "usd", kind: "level", perRep: false, help: "Revenue ÷ sales, this month." },
  { key: "min_margin", label: "Minimum gross margin per job", unit: "pct", kind: "level", perRep: false, help: "Jobs below this are flagged. Until set, the quote margin warning % in Settings is used." },
  { key: "collected_month", label: "Cash collected this month", unit: "usd", kind: "cumulative", perRep: false, help: "Payments received on RyzeOS invoices in the month." },
  { key: "installs_week", label: "Install capacity per week (jobs)", unit: "count", kind: "level", perRep: false, help: "Jobs with a crew visit in the next 7 days, compared with what the crews can do." },
];
export const targetDef = (key: string) => TARGETS.find((t) => t.key === key);

/** Parse a typed target: "$120,000" → 120000, "25%" → 25, blank → null (cleared). Negative or silly values → null. */
export function parseTarget(raw: unknown, unit: TargetUnit): number | null {
  const s = String(raw ?? "").replace(/[$,%\s]/g, "");
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  if (unit === "pct" && n > 100) return null;
  if (unit === "count") return Math.round(n);
  return Math.round(n * 100) / 100;
}

/** The Arizona calendar month `now` falls in, "2027-01" (Arizona is UTC-7 all year). */
export const azMonth = (now = new Date()) => new Date(now.getTime() - 7 * 3_600_000).toISOString().slice(0, 7);
/** "2026-12" + 1 → "2027-01" */
export function addMonths(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}
/** "2027-01" → "January 2027" */
export const monthLabel = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
/** The months whose targets can be set: this one and the next two. Past months are kept as they were. */
export const settableMonths = (now = new Date()) => [0, 1, 2].map((n) => addMonths(azMonth(now), n));

export type TargetRow = { key: string; userId: string; value: number };
export type MonthTargetRow = { month: string; key: string; userId: string; value: number | null };
/**
 * The targets in force in `month`: for each one, the latest month saved up to then, otherwise the starting target
 * saved before targets had months. A month saved as blank means no target from that month on.
 */
export function targetsForMonth(base: TargetRow[], months: MonthTargetRow[], month: string): TargetRow[] {
  const latest = new Map<string, { key: string; userId: string; value: number | null }>();
  for (const b of base) latest.set(`${b.key}:${b.userId}`, b);
  for (const r of months.filter((x) => x.month <= month).sort((a, b) => a.month.localeCompare(b.month))) latest.set(`${r.key}:${r.userId}`, r);
  return [...latest.values()].flatMap((r) => (r.value == null ? [] : [{ key: r.key, userId: r.userId, value: r.value }]));
}

/** How far through the Arizona month `now` is, 0 to 1 (Arizona has no daylight saving: UTC-7 all year). */
export function monthElapsed(now = new Date()) {
  const az = new Date(now.getTime() - 7 * 3_600_000);
  const y = az.getUTCFullYear(), m = az.getUTCMonth();
  const start = Date.UTC(y, m, 1, 7), end = Date.UTC(y, m + 1, 1, 7);
  return Math.min(1, Math.max(0, (now.getTime() - start) / (end - start)));
}

export type TargetStatus = "no_target" | "ahead" | "on_track" | "behind" | "at_or_above" | "below";
export type Judged = { target: number | null; expected: number | null; status: TargetStatus; ofTarget: number | null };

/**
 * A cumulative number (revenue so far) is judged against where it should be by now: 40% through the month, a
 * $100,000 goal expects $40,000. Within 10% under counts as on track. A level number (close rate) is judged as is.
 * `lowerIsBetter` is not used by any target yet.
 */
export function judge(actual: number, target: number | null | undefined, kind: TargetDef["kind"], elapsed: number): Judged {
  if (target == null || target <= 0) return { target: null, expected: null, status: "no_target", ofTarget: null };
  const ofTarget = Math.round((actual / target) * 1000) / 10;
  if (kind === "level") return { target, expected: target, status: actual >= target ? "at_or_above" : "below", ofTarget };
  const expected = Math.round(target * elapsed * 100) / 100;
  if (expected <= 0) return { target, expected, status: "on_track", ofTarget };
  const r = actual / expected;
  return { target, expected, status: r >= 1 ? "ahead" : r >= 0.9 ? "on_track" : "behind", ofTarget };
}

// ───────────── Snapshot hash ─────────────

/** JSON with object keys sorted at every level, so the same numbers always serialize the same way. */
export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (v instanceof Date) return JSON.stringify(v.toISOString());
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(",")}}`;
}
/** The fingerprint of a snapshot's numbers. Keys named in `ignore` (the time it was taken) don't count. */
export function snapshotHash(data: Record<string, unknown>, ignore: string[] = ["takenAt"]) {
  const copy = Object.fromEntries(Object.entries(data).filter(([k]) => !ignore.includes(k)));
  return createHash("sha256").update(stableStringify(copy)).digest("hex");
}

// ───────────── Rules (no AI) ─────────────

export type Severity = "critical" | "warning";
export type AlertCandidate = { rule: string; subject: string; severity: Severity; title: string; detail: string; link: string | null };

export const RULES = {
  margin_below_floor: "Job sold below the minimum margin",
  discount_over_cap: "Discount over the company cap",
  invoice_past_due: "Invoice 30+ days past due",
  install_no_po: "Install soon with no purchase order sent",
  lead_untouched: "New lead not called or texted",
  low_review: "Review of 3 stars or less",
} as const;
export type RuleKey = keyof typeof RULES;

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const shortDay = (d: Date) => d.toLocaleDateString("en-US", { timeZone: AZ, weekday: "short", month: "short", day: "numeric" });

export type MarginInput = { id: string; number: number; customer: string; price: number; profit: number; margin: number; estimate: boolean };
/** Jobs whose profit per job (Reports › Profit per job math) is under the floor. Estimated costs are said so. */
export function marginRule(jobs: MarginInput[], floorPct: number): AlertCandidate[] {
  return jobs.filter((j) => j.price > 0 && j.margin < floorPct).map((j) => ({
    rule: "margin_below_floor", subject: `job:${j.id}`, severity: j.margin < floorPct - 10 ? "critical" : "warning",
    title: `Job #${j.number} ${j.customer}: ${j.margin}% margin`,
    detail: `${usd(j.profit)} profit on ${usd(j.price)}, under the ${floorPct}% minimum.${j.estimate ? " Some costs are still estimates (POs, crew pay or commission not final)." : ""}`,
    link: `/jobs/${j.id}`,
  }));
}

export type DiscountInput = { id: string; number: number; customer: string; subtotal: number; discount: number; customerId: string };
/** Signed contracts whose discount is more than `capPct` of the subtotal (the company cap is discount + GoodLeap fee). */
export function discountRule(contracts: DiscountInput[], capPct: number): AlertCandidate[] {
  return contracts.flatMap((c) => {
    if (c.subtotal <= 0 || c.discount <= 0) return [];
    const pct = Math.round((c.discount / c.subtotal) * 1000) / 10;
    if (pct <= capPct) return [];
    return [{ rule: "discount_over_cap", subject: `contract:${c.id}`, severity: "warning" as const,
      title: `Contract #${c.number} ${c.customer}: ${pct}% discount`,
      detail: `${usd(c.discount)} off ${usd(c.subtotal)}, over the ${capPct}% cap (discount + GoodLeap fee together).`, link: `/customers/${c.customerId}` }];
  });
}

export type InvoiceInput = { id: string; number: number; customer: string; balance: number; dueAt: Date | null; issuedAt: Date | null };
/** Unpaid balances whose due date (or send date when there is none) is 30 or more days ago; 60+ days is critical. */
export function pastDueRule(invoices: InvoiceInput[], now: Date, days = 30): AlertCandidate[] {
  return invoices.flatMap((i) => {
    const from = i.dueAt ?? i.issuedAt;
    if (!from || i.balance <= 0) return [];
    const late = Math.floor((now.getTime() - from.getTime()) / DAY);
    if (late < days) return [];
    return [{ rule: "invoice_past_due", subject: `invoice:${i.id}`, severity: late >= 60 ? "critical" as const : "warning" as const,
      title: `Invoice #${i.number} ${i.customer}: ${usd(i.balance)} owed`, detail: `${late} days past ${i.dueAt ? "due" : "sent"}.`, link: `/invoices/${i.id}` }];
  });
}

export type InstallInput = { jobId: string; number: number; customer: string; startAt: Date; poSent: boolean; poCount: number };
/** Crew visits in the next `days` days on jobs with no purchase order sent to a vendor yet. */
export function installNoPoRule(visits: InstallInput[], now: Date, days = 3): AlertCandidate[] {
  const seen = new Set<string>();
  return visits.filter((v) => v.startAt.getTime() >= now.getTime() && v.startAt.getTime() - now.getTime() <= days * DAY && !v.poSent)
    .sort((a, b) => +a.startAt - +b.startAt)
    .filter((v) => (seen.has(v.jobId) ? false : (seen.add(v.jobId), true)))
    .map((v) => ({ rule: "install_no_po", subject: `job:${v.jobId}`, severity: v.startAt.getTime() - now.getTime() <= DAY ? "critical" as const : "warning" as const,
      title: `Job #${v.number} ${v.customer}: install ${shortDay(v.startAt)}`,
      detail: v.poCount ? `${v.poCount} purchase order${v.poCount === 1 ? "" : "s"} drafted but none sent to the vendor.` : "No purchase order on the job.", link: `/jobs/${v.jobId}` }));
}

export type LeadInput = { id: string; customerId: string; name: string; note: string };
/** New leads nobody has called or texted (the daily brief's list). */
export function untouchedLeadRule(leads: LeadInput[]): AlertCandidate[] {
  return leads.map((l) => ({ rule: "lead_untouched", subject: `opportunity:${l.id}`, severity: "warning" as const, title: `${l.name}: new lead not contacted`, detail: l.note, link: `/customers/${l.customerId}` }));
}

export type ReviewInput = { id: string; rating: number; reviewer: string | null; source: string | null; reviewedAt: Date; customerId: string | null };
/** Reviews of 3 stars or less in the last `days` days. */
export function lowReviewRule(reviews: ReviewInput[], now: Date, days = 30): AlertCandidate[] {
  return reviews.filter((r) => r.rating <= 3 && now.getTime() - r.reviewedAt.getTime() <= days * DAY).map((r) => ({
    rule: "low_review", subject: `review:${r.id}`, severity: r.rating <= 2 ? "critical" as const : "warning" as const,
    title: `${r.rating}-star review${r.reviewer ? ` from ${r.reviewer}` : ""}`, detail: `${r.source ?? "Review"} on ${shortDay(r.reviewedAt)}.`,
    link: r.customerId ? `/customers/${r.customerId}` : null }));
}

export type ExistingAlert = { id: string; rule: string; subject: string; status: string };
/**
 * What a check changes: every candidate is written (new ones open, open ones refreshed; one the Owner dismissed stays
 * dismissed), and open alerts of the rules that ran that weren't found again are resolved. Rules that didn't run
 * (for example because their data is missing) leave their alerts alone.
 */
export function reconcile(existing: ExistingAlert[], found: AlertCandidate[], rulesRun: string[]) {
  const key = (a: { rule: string; subject: string }) => `${a.rule}|${a.subject}`;
  const foundKeys = new Set(found.map(key));
  const byKey = new Map(existing.map((e) => [key(e), e]));
  const upsert = found.map((f) => ({ ...f, reopen: byKey.get(key(f))?.status === "resolved" }));
  const resolve = existing.filter((e) => e.status === "open" && rulesRun.includes(e.rule) && !foundKeys.has(key(e))).map((e) => e.id);
  return { upsert, resolve };
}
