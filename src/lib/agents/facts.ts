/**
 * The verified facts APEX and ATLAS are given (David 2026-12-18). Pure functions, no database: the data comes in from
 * ./data.ts, and tests/agents.test.ts checks the math. The AI only ever sees these facts.
 *
 * APEX (sales) reuses the Command Center's phase 1 snapshot (same numbers as the leaderboard, Reports and daily brief)
 * plus targets and the open sales alerts.
 * ATLAS (production) uses the same attention rules as the Projects screen (days in stage past the stage's limit,
 * permits, PO problems, no project manager) plus crews booked on overlapping visits and finished jobs still owed.
 */
import { judge, monthElapsed, TARGETS, type TargetDef } from "../command-center/core";
import type { Fact } from "./core";

const DAY = 86_400_000;
const AZ = "America/Phoenix";
const azDate = (d: Date) => d.toLocaleDateString("en-US", { timeZone: AZ, weekday: "short", month: "short", day: "numeric" });
const azTime = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: AZ, hour: "numeric", minute: "2-digit" });
const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: AZ });

// ── APEX ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The subset of the phase 1 snapshot APEX reads (src/lib/command-center/metrics.ts buildMetrics). */
export type SalesSnapshot = {
  month: string;
  sales: { revenue: number; sales: number; avgSale: number; sits: number; closeRate: number };
  reps: { id: string; name: string; sits: number; sales: number; closeRate: number; revenue: number }[];
  pipeline: { deals: number; value: number };
  margin: { jobs: number; margin: number; floor: number; below: number };
  installs: { next7Jobs: number; next7Value: number };
  leads: { untouched: number; cold: number; atRisk: number; atRiskValue: number };
};
export type TargetRow = { key: string; userId: string; value: number };
export type AlertRow = { id: string; rule: string; severity: string; title: string; link: string | null };

const SALES_TARGETS = ["revenue_month", "sales_month", "close_rate", "avg_ticket"];
const SALES_RULES = ["discount_over_cap", "lead_untouched"];
const salesActual = (key: string, s: SalesSnapshot) => (key === "revenue_month" ? s.sales.revenue : key === "sales_month" ? s.sales.sales : key === "close_rate" ? s.sales.closeRate : s.sales.avgSale);
const unitOf = (d: TargetDef) => (d.unit === "usd" ? "usd" : d.unit === "pct" ? "pct" : "count") as Fact["unit"];

export function apexFacts(s: SalesSnapshot, targets: TargetRow[], alerts: AlertRow[], now: Date): Fact[] {
  const f: Fact[] = [
    { key: "sales.revenue", label: `Sales revenue so far in ${s.month}`, value: s.sales.revenue, unit: "usd" },
    { key: "sales.count", label: `Sales so far in ${s.month}`, value: s.sales.sales, unit: "count" },
    { key: "sales.avgSale", label: "Average sale this month", value: s.sales.avgSale, unit: "usd" },
    { key: "sales.sits", label: "Appointments sat this month", value: s.sales.sits, unit: "count" },
    { key: "sales.closeRate", label: "Close rate this month", value: s.sales.closeRate, unit: "pct" },
    { key: "pipeline.deals", label: "Open deals in the sales pipeline", value: s.pipeline.deals, unit: "count" },
    { key: "pipeline.value", label: "Open pipeline value", value: s.pipeline.value, unit: "usd" },
    { key: "leads.untouched", label: "Leads not contacted yet", value: s.leads.untouched, unit: "count" },
    { key: "leads.cold", label: "Leads going cold", value: s.leads.cold, unit: "count" },
    { key: "leads.atRisk", label: "Deals stalled", value: s.leads.atRisk, unit: "count" },
    { key: "leads.atRiskValue", label: "Value of stalled deals", value: s.leads.atRiskValue, unit: "usd" },
  ];
  const elapsed = monthElapsed(now);
  let behind = 0;
  const missingTargets: string[] = [];
  for (const key of SALES_TARGETS) {
    const def = TARGETS.find((t) => t.key === key)!;
    const t = targets.find((x) => x.key === key && x.userId === "");
    if (!t) { missingTargets.push(def.label); continue; }
    const j = judge(salesActual(key, s), t.value, def.kind, elapsed);
    if (j.status === "behind" || j.status === "below") behind++;
    f.push({ key: `target.${key}`, label: `Target: ${def.label}`, value: t.value, unit: unitOf(def) });
    if (def.kind === "cumulative" && j.expected != null) f.push({ key: `pace.${key}`, label: `Where ${def.label.toLowerCase()} should be by today`, value: Math.round(j.expected * 10) / 10, unit: unitOf(def) });
    f.push({ key: `status.${key}`, label: `Status: ${def.label}`, value: j.status.replace(/_/g, " "), unit: "text" });
  }
  // Reps with the most sits first, at most 10, carried-over sales already left out by the snapshot.
  [...s.reps].sort((a, b) => b.sits - a.sits || a.name.localeCompare(b.name)).slice(0, 10).forEach((r, i) => {
    const repTarget = targets.find((x) => x.key === "close_rate" && x.userId === r.id) ?? targets.find((x) => x.key === "close_rate" && x.userId === "");
    f.push({ key: `rep${i + 1}.name`, label: `Rep ${i + 1}`, value: r.name, unit: "text" });
    f.push({ key: `rep${i + 1}.sits`, label: `${r.name}: appointments sat`, value: r.sits, unit: "count" });
    f.push({ key: `rep${i + 1}.sales`, label: `${r.name}: sales`, value: r.sales, unit: "count" });
    f.push({ key: `rep${i + 1}.closeRate`, label: `${r.name}: close rate`, value: r.closeRate, unit: "pct" });
    f.push({ key: `rep${i + 1}.revenue`, label: `${r.name}: sales revenue`, value: r.revenue, unit: "usd" });
    if (repTarget) f.push({ key: `rep${i + 1}.closeTarget`, label: `${r.name}: close rate target`, value: repTarget.value, unit: "pct" });
  });
  const salesAlerts = alerts.filter((a) => SALES_RULES.includes(a.rule));
  salesAlerts.slice(0, 10).forEach((a, i) => f.push({ key: `alert${i + 1}`, label: `Open alert (${a.severity})`, value: a.title, unit: "text", link: a.link }));
  f.push({ key: "flag.targetsBehind", label: "Sales targets behind pace", value: behind, unit: "count" });
  f.push({ key: "flag.untouched", label: "Leads nobody has contacted", value: s.leads.untouched, unit: "count" });
  f.push({ key: "flag.discounts", label: "Contracts with a discount over the cap", value: alerts.filter((a) => a.rule === "discount_over_cap").length, unit: "count" });
  f.push({ key: "flag.stalled", label: "Stalled deals", value: s.leads.atRisk, unit: "count" });
  if (missingTargets.length) f.push({ key: "missing.targets", label: "Targets not set", value: `No target set yet for: ${missingTargets.join(", ")}.`, unit: "text" });
  return f;
}

// ── ATLAS ────────────────────────────────────────────────────────────────────────────────────────────────────────

export type OpsJob = { id: string; number: number; customer: string; stageKey: string; stageName: string; staleAfterDays: number | null; stageEnteredAt: Date; projectManager: string | null; contractValue: number };
export type OpsVisit = { id: string; jobId: string | null; jobNumber: number | null; customer: string | null; startAt: Date; endAt: Date | null; allDay: boolean; crew: string[];
  /** Crew member ids, same order as `crew` (ATLAS package T07: identity by id, so two people with one name never clash). */
  crewIds?: string[] };
export type OpsPermit = { jobId: string; name: string; status: string; submittedAt: Date | null };
export type OpsPo = { jobId: string | null; number: number; status: string; neededBy: Date | null; vendor: string | null; deliveryNote: string | null };
export type OpsOwed = { jobId: string; number: number; customer: string; invoiced: boolean; balance: number };
export type OpsInput = { now: Date; jobs: OpsJob[]; visits: OpsVisit[]; permits: OpsPermit[]; pos: OpsPo[]; owed: OpsOwed[] };

/** Same as the Projects screen (src/app/(app)/projects/page.tsx). */
export const DEFAULT_STALE_DAYS = 10;
export const PERMIT_WAIT_DAYS = 14;
/** A visit with no end time is counted as one hour; all-day visits take the whole Arizona day. */
export const DEFAULT_VISIT_MS = 3_600_000;
const SENT = ["sent", "received", "will_call", "issue"];

const spanOf = (v: OpsVisit): [number, number] => {
  if (v.allDay) { const d = ymd(v.startAt); const s = Date.parse(`${d}T00:00:00-07:00`); return [s, s + DAY]; }
  const s = v.startAt.getTime();
  return [s, Math.max(s + 1, v.endAt ? v.endAt.getTime() : s + DEFAULT_VISIT_MS)];
};

/**
 * Crew members booked on two visits whose times overlap (different visits; the same visit can't clash with itself).
 * Grouped by crew member id when known, else by name (older callers).
 */
export function crewOverlaps(visits: OpsVisit[]) {
  const byCrew = new Map<string, { name: string; list: OpsVisit[] }>();
  for (const v of visits) v.crew.forEach((name, i) => {
    const id = v.crewIds?.[i] ?? `name:${name}`;
    const e = byCrew.get(id) ?? { name, list: [] };
    if (!e.list.some((x) => x.id === v.id)) e.list.push(v);
    byCrew.set(id, e);
  });
  const out: { crew: string; a: OpsVisit; b: OpsVisit }[] = [];
  for (const { name: crew, list } of [...byCrew.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    const sorted = [...list].sort((x, y) => spanOf(x)[0] - spanOf(y)[0]);
    for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length; j++) {
      if (spanOf(sorted[j])[0] >= spanOf(sorted[i])[1]) break;
      if (sorted[i].id !== sorted[j].id) out.push({ crew, a: sorted[i], b: sorted[j] });
    }
  }
  return out;
}

/** Jobs past their stage's day limit (On Hold never counts), longest wait first. */
export function stuckJobs(jobs: OpsJob[], now: Date) {
  return jobs
    .map((j) => ({ j, days: Math.floor((now.getTime() - j.stageEnteredAt.getTime()) / DAY), limit: j.staleAfterDays ?? DEFAULT_STALE_DAYS }))
    .filter((x) => x.j.stageKey !== "on_hold" && x.days > x.limit)
    .sort((a, b) => b.days - a.days || a.j.number - b.j.number);
}

/** The next visit for each job from now on. */
function nextVisitByJob(visits: OpsVisit[], now: Date) {
  const m = new Map<string, OpsVisit>();
  for (const v of [...visits].sort((a, b) => a.startAt.getTime() - b.startAt.getTime())) if (v.jobId && v.startAt >= now && !m.has(v.jobId)) m.set(v.jobId, v);
  return m;
}

export function atlasFacts(o: OpsInput): Fact[] {
  const { now } = o;
  const in3 = now.getTime() + 3 * DAY, in7 = now.getTime() + 7 * DAY;
  const jobById = new Map(o.jobs.map((j) => [j.id, j]));
  const next = nextVisitByJob(o.visits, now);
  const upcoming7 = o.visits.filter((v) => v.startAt >= now && v.startAt.getTime() < in7);
  const jobs7 = new Set(upcoming7.map((v) => v.jobId).filter((x): x is string => !!x));
  const value7 = Math.round([...jobs7].reduce((a, id) => a + (jobById.get(id)?.contractValue ?? 0), 0) * 100) / 100;
  const overlaps = crewOverlaps(o.visits.filter((v) => v.startAt >= now));
  const stuck = stuckJobs(o.jobs, now);
  const noPm = o.jobs.filter((j) => !j.projectManager);

  // Installs in the next 3 days with no PO sent (same rule as the Command Center alert).
  const poByJob = new Map<string, OpsPo[]>();
  for (const p of o.pos) if (p.jobId) poByJob.set(p.jobId, [...(poByJob.get(p.jobId) ?? []), p]);
  const noPo = [...next.values()].filter((v) => v.startAt.getTime() <= in3 && !(poByJob.get(v.jobId!) ?? []).some((p) => SENT.includes(p.status)));
  const poLate = o.pos.filter((p) => p.status === "sent" && p.neededBy && p.neededBy < now);
  const poIssue = o.pos.filter((p) => p.status === "issue");

  const permitFlags: { jobId: string; text: string }[] = [];
  for (const p of o.permits) {
    const start = next.get(p.jobId)?.startAt;
    if (p.status === "denied") permitFlags.push({ jobId: p.jobId, text: `${p.name} was denied` });
    else if (p.status === "needed" && start && start.getTime() <= in7) permitFlags.push({ jobId: p.jobId, text: `${p.name} not submitted, install ${azDate(start)}` });
    else if (p.status === "submitted" && p.submittedAt && Math.floor((now.getTime() - p.submittedAt.getTime()) / DAY) > PERMIT_WAIT_DAYS)
      permitFlags.push({ jobId: p.jobId, text: `${p.name} waiting ${Math.floor((now.getTime() - p.submittedAt.getTime()) / DAY)} days` });
  }
  const owedTotal = Math.round(o.owed.reduce((a, x) => a + x.balance, 0) * 100) / 100;
  const notInvoiced = o.owed.filter((x) => !x.invoiced);
  const jobLabel = (id: string | null, num?: number | null, cust?: string | null) => { const j = id ? jobById.get(id) : undefined; return `Job #${j?.number ?? num ?? "?"} (${j?.customer ?? cust ?? "no customer"})`; };

  const f: Fact[] = [
    { key: "jobs.open", label: "Open production jobs", value: o.jobs.length, unit: "count" },
    { key: "installs.next7Jobs", label: "Jobs with a crew visit in the next 7 days", value: jobs7.size, unit: "count" },
    { key: "installs.next7Visits", label: "Crew visits in the next 7 days", value: upcoming7.length, unit: "count" },
    { key: "installs.next7Value", label: "Contract value of those jobs", value: value7, unit: "usd" },
    { key: "flag.crewClash", label: "Crew double-bookings coming up", value: overlaps.length, unit: "count" },
    { key: "flag.stuck", label: "Jobs past their stage's day limit", value: stuck.length, unit: "count" },
    { key: "flag.noPo", label: "Installs in the next 3 days with no PO sent", value: noPo.length, unit: "count" },
    { key: "flag.poLate", label: "POs sent but past their needed-by date", value: poLate.length, unit: "count" },
    { key: "flag.poIssue", label: "POs delivered short or damaged", value: poIssue.length, unit: "count" },
    { key: "flag.permits", label: "Permit problems", value: permitFlags.length, unit: "count" },
    { key: "flag.noPm", label: "Open jobs with no project manager", value: noPm.length, unit: "count" },
    { key: "owed.jobs", label: "Finished jobs not fully paid (including ones with no invoice)", value: o.owed.length, unit: "count" },
    { key: "owed.total", label: "Owed on finished jobs", value: owedTotal, unit: "usd" },
    { key: "flag.notInvoiced", label: "Finished jobs with no invoice", value: notInvoiced.length, unit: "count" },
  ];
  overlaps.slice(0, 6).forEach((x, i) => f.push({ key: `clash${i + 1}`, label: `Double-booking ${i + 1}`,
    value: `${x.crew}: ${jobLabel(x.a.jobId, x.a.jobNumber, x.a.customer)} at ${azDate(x.a.startAt)} ${x.a.allDay ? "all day" : azTime(x.a.startAt)} overlaps ${jobLabel(x.b.jobId, x.b.jobNumber, x.b.customer)} at ${x.b.allDay ? "all day" : azTime(x.b.startAt)}`,
    unit: "text", link: x.a.jobId ? `/jobs/${x.a.jobId}` : null }));
  stuck.slice(0, 8).forEach((x, i) => f.push({ key: `stuck${i + 1}`, label: `Stuck job ${i + 1}`,
    value: `${jobLabel(x.j.id)}: ${x.days} days in ${x.j.stageName} (limit ${x.limit})${x.j.projectManager ? `, PM ${x.j.projectManager}` : ", no PM"}`, unit: "text", link: `/jobs/${x.j.id}` }));
  noPo.slice(0, 6).forEach((v, i) => f.push({ key: `nopo${i + 1}`, label: `No PO ${i + 1}`, value: `${jobLabel(v.jobId)} installs ${azDate(v.startAt)} with no PO sent`, unit: "text", link: `/jobs/${v.jobId}` }));
  poLate.slice(0, 6).forEach((p, i) => f.push({ key: `polate${i + 1}`, label: `Late PO ${i + 1}`, value: `PO #${p.number}${p.vendor ? ` (${p.vendor})` : ""} for ${jobLabel(p.jobId)} was needed by ${azDate(p.neededBy!)}`, unit: "text", link: p.jobId ? `/jobs/${p.jobId}` : null }));
  poIssue.slice(0, 6).forEach((p, i) => f.push({ key: `poissue${i + 1}`, label: `PO problem ${i + 1}`, value: `PO #${p.number}${p.vendor ? ` (${p.vendor})` : ""} for ${jobLabel(p.jobId)} short or damaged${p.deliveryNote ? `: ${p.deliveryNote.slice(0, 120)}` : ""}`, unit: "text", link: p.jobId ? `/jobs/${p.jobId}` : null }));
  permitFlags.slice(0, 6).forEach((p, i) => f.push({ key: `permit${i + 1}`, label: `Permit ${i + 1}`, value: `${jobLabel(p.jobId)}: ${p.text}`, unit: "text", link: `/jobs/${p.jobId}` }));
  [...o.owed].sort((a, b) => b.balance - a.balance).slice(0, 6).forEach((x, i) => f.push({ key: `owed${i + 1}`, label: `Owed ${i + 1}`,
    value: `Job #${x.number} (${x.customer}): ${x.invoiced ? `$${Math.round(x.balance).toLocaleString("en-US")} still owed` : "finished with no invoice"}`, unit: "text", link: `/jobs/${x.jobId}` }));
  f.push({ key: "missing.crewHours", label: "Crew capacity", value: "RyzeOS doesn't track planned crew hours or weekly crew capacity yet, so workload per crew can't be judged.", unit: "text" });
  return f;
}
