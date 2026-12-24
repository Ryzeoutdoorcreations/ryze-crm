/**
 * Verified facts from the ATLAS shadow readiness/handoff checks and margin bands, for the ATLAS report
 * (src/lib/agents/data.ts). Pure; the board comes from ./board.ts. The AI only sees these numbers.
 */
import type { Fact } from "../agents/core";
import { MARGIN_LABEL, READINESS_LABEL, type MarginBand, type ReadinessBand } from "./policy";
import type { ReadinessResult } from "./readiness";

type Row = { id: string; number: number; customer: string; stageKey: string; nextVisit: { startAt: Date } | null; readiness: ReadinessResult; margin: { pct: number | null; band: MarginBand } };
type Board = { asOf: Date; policyVersion: number; rows: Row[]; upcoming: Row[]; handoff: Row[] };

const AZ = "America/Phoenix";
const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: AZ, weekday: "short", month: "short", day: "numeric" });

export function readinessFacts(b: Board): Fact[] {
  const f: Fact[] = [];
  const blockedSoon = b.upcoming.filter((r) => r.readiness.criticalBlocked);
  const bands: ReadinessBand[] = ["ready", "conditional", "at_risk", "not_ready", "unknown"];
  f.push({ key: "ready.policyVersion", label: "ATLAS policy version in use (0 = approved defaults)", value: b.policyVersion, unit: "count" });
  f.push({ key: "ready.upcoming", label: "Jobs with an install visit in the next 14 days", value: b.upcoming.length, unit: "count" });
  for (const band of bands) f.push({ key: `ready.${band}`, label: `Upcoming installs rated ${READINESS_LABEL[band]} (shadow check)`, value: b.upcoming.filter((r) => r.readiness.band === band).length, unit: "count" });
  f.push({ key: "flag.blockedSoon", label: "Upcoming installs with a critical blocker (shadow check, nothing blocked for real)", value: blockedSoon.length, unit: "count" });
  const incomplete = b.handoff.filter((r) => r.readiness.requirements.some((q) => q.group === "handoff" && (q.status === "unmet" || q.status === "unknown") && (q.severity === "critical" || q.severity === "high")));
  f.push({ key: "flag.handoffGaps", label: "Newly sold / pre-production jobs missing a critical or high handoff item", value: incomplete.length, unit: "count" });
  const mb: MarginBand[] = ["high_risk", "critical", "unknown"];
  for (const band of mb) f.push({ key: `margin.${band}`, label: `Open jobs with margin ${MARGIN_LABEL[band]}`, value: b.rows.filter((r) => r.margin.band === band).length, unit: "count" });

  blockedSoon.slice(0, 6).forEach((r, i) => f.push({ key: `blocked${i + 1}`, label: `Install blocker ${i + 1}`,
    value: `Job #${r.number} (${r.customer}) installs ${day(r.nextVisit!.startAt)}: ${r.readiness.blockers.filter((x) => x.severity === "critical").map((x) => x.label.toLowerCase()).join(", ")}`,
    unit: "text", link: `/jobs/${r.id}` }));
  incomplete.slice(0, 6).forEach((r, i) => f.push({ key: `handoff${i + 1}`, label: `Handoff gap ${i + 1}`,
    value: `Job #${r.number} (${r.customer}): ${r.readiness.blockers.filter((x) => x.group === "handoff" && (x.severity === "critical" || x.severity === "high")).map((x) => x.label.toLowerCase()).join(", ")}`,
    unit: "text", link: `/jobs/${r.id}` }));
  b.rows.filter((r) => r.margin.band === "critical" || r.margin.band === "high_risk").slice(0, 6).forEach((r, i) => f.push({ key: `lowmargin${i + 1}`, label: `Low margin ${i + 1}`,
    value: `Job #${r.number} (${r.customer}): ${r.margin.pct}% margin, ${MARGIN_LABEL[r.margin.band]}`, unit: "text", link: `/jobs/${r.id}` }));
  f.push({ key: "missing.rulesPending", label: "Readiness rules not checked yet", value: "811 and HOA need per job, Ryze installation standards, weather and equipment are not checked until those rules are approved.", unit: "text" });
  return f;
}
