/**
 * ATLAS operating policy (ATLAS implementation package v1.0, David 2026-12-20). Pure: no database. The approved
 * defaults live here; the Owner can change them in Command Center › ATLAS › Policy, and every change is saved as a
 * new version (./policy-store.ts). Unit-tested in tests/atlas.test.ts.
 *
 * Phase 1 is read-only: these numbers drive the shadow readiness/handoff scores and margin bands on the ATLAS page.
 * Nothing here blocks a job, moves a stage, messages anyone or raises ATLAS above authority level 2.
 */

export type MarginBand = "excellent" | "healthy" | "at_risk" | "high_risk" | "critical" | "unknown";
export type ReadinessBand = "ready" | "conditional" | "at_risk" | "not_ready" | "unknown";
export type Priority = "P1" | "P2" | "P3" | "P4" | "P5";

export type AtlasPolicy = {
  /** Margin bands, lower edge of each band in percent (A17). Below highRisk = critical. */
  margin: { excellent: number; healthy: number; atRisk: number; highRisk: number; erosionTargetPts: number; reconcileBusinessDays: number };
  /** Readiness score bands (A51): 100 ready, conditional ≥ 90, at risk ≥ 75, below that not ready. */
  readiness: { conditional: number; atRisk: number; auditHoursBefore: number[] };
  /** Business-hour deadlines in hours (A39–A45): 1 business day = workday length. */
  sla: { salesDocsHours: number; handoffReviewHours: number; minorCorrectionHours: number; majorCorrectionDays: number; welcomeDays: number; acceptanceDays: number };
  /** Acknowledgment deadlines by priority (A46–A50), business hours; P1 = immediately (0), P5 = weekly review. */
  ack: Record<Priority, number>;
  /** Work calendar in America/Phoenix (configurable; holidays as YYYY-MM-DD). Days: 0 = Sunday. */
  calendar: { workdays: number[]; start: string; end: string; holidays: string[] };
  /** Escalation roster (user ids). Empty = not set: escalation can't be switched on until it is (package §7). */
  roster: { productionManagerIds: string[]; backupIds: string[]; ceoIds: string[] };
  /** Feature flags. Every one is off in Phase 1 and the page says so; turning one on needs a later phase. */
  flags: { enforceGates: boolean; issueEscalation: boolean; customerMessages: boolean; voice: boolean; level3Proposals: boolean; level4Actions: boolean };
};

export const DEFAULT_POLICY: AtlasPolicy = {
  margin: { excellent: 60, healthy: 50, atRisk: 45, highRisk: 40, erosionTargetPts: 3, reconcileBusinessDays: 5 },
  readiness: { conditional: 90, atRisk: 75, auditHoursBefore: [48, 24] },
  sla: { salesDocsHours: 2, handoffReviewHours: 4, minorCorrectionHours: 4, majorCorrectionDays: 1, welcomeDays: 1, acceptanceDays: 2 },
  ack: { P1: 0, P2: 1, P3: 4, P4: 8, P5: 40 },
  calendar: { workdays: [1, 2, 3, 4, 5], start: "07:00", end: "17:00", holidays: [] },
  roster: { productionManagerIds: [], backupIds: [], ceoIds: [] },
  flags: { enforceGates: false, issueEscalation: false, customerMessages: false, voice: false, level3Proposals: false, level4Actions: false },
};

/** Flags that stay locked off in this build whatever the saved policy says (each needs its own later phase + approval). */
export const LOCKED_FLAGS: (keyof AtlasPolicy["flags"])[] = ["enforceGates", "issueEscalation", "customerMessages", "voice", "level3Proposals", "level4Actions"];

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** Merge a saved (possibly older, partial) policy over the defaults so new fields always have a value. */
export function withDefaults(p: unknown): AtlasPolicy {
  const s = (p && typeof p === "object" ? p : {}) as Partial<AtlasPolicy>;
  return {
    margin: { ...DEFAULT_POLICY.margin, ...(s.margin ?? {}) },
    readiness: { ...DEFAULT_POLICY.readiness, ...(s.readiness ?? {}) },
    sla: { ...DEFAULT_POLICY.sla, ...(s.sla ?? {}) },
    ack: { ...DEFAULT_POLICY.ack, ...(s.ack ?? {}) },
    calendar: { ...DEFAULT_POLICY.calendar, ...(s.calendar ?? {}) },
    roster: { ...DEFAULT_POLICY.roster, ...(s.roster ?? {}) },
    flags: { ...DEFAULT_POLICY.flags, ...(s.flags ?? {}) },
  };
}

/** Everything wrong with a policy, in plain words. Empty = valid. Overlapping or out-of-order bands are rejected (T28). */
export function validatePolicy(p: AtlasPolicy): string[] {
  const e: string[] = [];
  const m = p.margin;
  for (const [k, v] of Object.entries(m)) if (!isNum(v) || v < 0 || v > 100) e.push(`Margin ${k} must be a number from 0 to 100.`);
  if (!(m.excellent > m.healthy && m.healthy > m.atRisk && m.atRisk > m.highRisk)) e.push("Margin bands must go down in order: excellent > healthy > at risk > high risk.");
  const r = p.readiness;
  if (!isNum(r.conditional) || !isNum(r.atRisk) || !(100 > r.conditional && r.conditional > r.atRisk && r.atRisk > 0)) e.push("Readiness bands must be 100 > conditional > at risk > 0.");
  if (!Array.isArray(r.auditHoursBefore) || !r.auditHoursBefore.length || r.auditHoursBefore.some((h) => !isNum(h) || h <= 0 || h > 336)) e.push("Readiness audit hours must be between 1 and 336.");
  for (const [k, v] of Object.entries(p.sla)) if (!isNum(v) || v < 0 || v > 30 * 24) e.push(`Deadline ${k} must be a positive number.`);
  const order: Priority[] = ["P1", "P2", "P3", "P4", "P5"];
  for (const k of order) if (!isNum(p.ack[k]) || p.ack[k] < 0) e.push(`${k} acknowledgment hours must be 0 or more.`);
  if (p.ack.P1 !== 0) e.push("P1 must be immediate (0 hours): critical issues are never delayed.");
  for (let i = 1; i < order.length; i++) if (p.ack[order[i]] < p.ack[order[i - 1]]) e.push(`${order[i]} can't be faster than ${order[i - 1]}.`);
  const c = p.calendar;
  if (!Array.isArray(c.workdays) || !c.workdays.length || c.workdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) e.push("Pick at least one workday.");
  if (!HHMM.test(c.start) || !HHMM.test(c.end) || c.start >= c.end) e.push("Work hours must be HH:MM with the start before the end.");
  if (!Array.isArray(c.holidays) || c.holidays.some((h) => !YMD.test(h))) e.push("Holidays must be dates like 2026-12-25.");
  for (const k of ["productionManagerIds", "backupIds", "ceoIds"] as const) if (!Array.isArray(p.roster[k]) || p.roster[k].some((x) => typeof x !== "string")) e.push(`Roster ${k} must be a list of users.`);
  for (const f of LOCKED_FLAGS) if (p.flags[f]) e.push(`"${f}" can't be switched on in this build. It needs its own phase and your separate approval.`);
  return e;
}

/** Margin band for a percent (A17). Null/NaN = unknown (zero or missing revenue, missing costs): never a made-up band. */
export function marginBand(pct: number | null | undefined, m = DEFAULT_POLICY.margin): MarginBand {
  if (pct == null || !Number.isFinite(pct)) return "unknown";
  if (pct >= m.excellent) return "excellent";
  if (pct >= m.healthy) return "healthy";
  if (pct >= m.atRisk) return "at_risk";
  if (pct >= m.highRisk) return "high_risk";
  return "critical";
}
export const MARGIN_REVIEW: Record<MarginBand, string> = {
  excellent: "No review", healthy: "No review", at_risk: "PM review", high_risk: "CEO approval", critical: "Block release pending CEO decision", unknown: "Review: margin can't be worked out",
};
export const MARGIN_LABEL: Record<MarginBand, string> = { excellent: "Excellent", healthy: "Healthy", at_risk: "At risk", high_risk: "High risk", critical: "Critical", unknown: "Unknown" };

/** Gross margin in percent, unrounded; zero/negative/missing revenue or missing costs → null (unknown), T09. */
export function grossMargin(revenue: number | null | undefined, directCosts: number | null | undefined): number | null {
  if (revenue == null || directCosts == null || !Number.isFinite(revenue) || !Number.isFinite(directCosts) || revenue <= 0) return null;
  return ((revenue - directCosts) / revenue) * 100;
}
/** Erosion in percentage points = baseline margin − current margin. Unknown if either is. */
export const erosionPts = (baseline: number | null, current: number | null) => (baseline == null || current == null ? null : baseline - current);

/** Readiness band (A51). Null score (no applicable requirements) = unknown, never 100%. A critical blocker always = not ready. */
export function readinessBand(score: number | null, criticalBlocked: boolean, r = DEFAULT_POLICY.readiness): ReadinessBand {
  if (criticalBlocked) return "not_ready";
  if (score == null) return "unknown";
  if (score >= 100) return "ready";
  if (score >= r.conditional) return "conditional";
  if (score >= r.atRisk) return "at_risk";
  return "not_ready";
}
export const READINESS_LABEL: Record<ReadinessBand, string> = { ready: "Ready", conditional: "Conditional", at_risk: "At risk", not_ready: "Not ready", unknown: "Unknown" };
