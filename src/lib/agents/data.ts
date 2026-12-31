import "server-only";
/**
 * Reads what APEX and ATLAS need from the database and turns it into verified facts (./facts.ts). Read only.
 * Test customers and Jobber history are left out, like every report screen.
 */
import { db } from "../db";
import { azDay, takeSnapshot } from "../command-center/metrics";
import { azMonth } from "../command-center/core";
import { loadTargets } from "../command-center/targets";
import { apexFacts, atlasFacts, type SalesSnapshot } from "./facts";
import type { AgentKey, Fact } from "./core";
import { liveScorecards } from "../apex/snapshot";
import { exceptionsFor } from "../apex/briefing";
import { CLASS_LABEL } from "../apex/score";
import { carterShadow } from "../carter/shadow";
import { atlasBoard } from "../atlas/board";
import { readinessFacts } from "../atlas/facts";

/** Apex scorecard (rolling 30 days), exceptions and the Carter shadow summary, so the 6 AM APEX report covers them (2026-12-20). */
async function scorecardFacts(now: Date): Promise<Fact[]> {
  const [cards, shadow] = await Promise.all([liveScorecards(now), carterShadow(now)]);
  const f: Fact[] = [];
  cards.slice(0, 10).forEach((c, i) => {
    f.push({ key: `score${i + 1}.rep`, label: `Scorecard ${i + 1}: rep`, value: c.name, unit: "text" });
    if (c.card.total != null) {
      f.push({ key: `score${i + 1}.total`, label: `${c.name}: official Apex score (of 100)`, value: Math.round(c.card.total * 10) / 10, unit: "count" });
      f.push({ key: `score${i + 1}.class`, label: `${c.name}: score class`, value: CLASS_LABEL[c.card.scoreClass!], unit: "text" });
    } else f.push({ key: `score${i + 1}.provisional`, label: `${c.name}: provisional, missing`, value: c.card.missing.join("; "), unit: "text" });
  });
  exceptionsFor(cards).slice(0, 12).forEach((e, i) => f.push({ key: `exception${i + 1}`, label: `Exception (${e.severity}): ${e.rule}`, value: `${e.rep}: ${e.fact}`, unit: "text" }));
  const s = shadow.summary;
  f.push({ key: "carter.wouldTransfer", label: "Carter shadow: deals past the rep's 72 hours, unsold", value: s.wouldTransfer, unit: "count" });
  f.push({ key: "carter.wouldTransferValue", label: "Carter shadow: value of those deals", value: s.wouldTransferValue, unit: "usd" });
  f.push({ key: "carter.repExclusive", label: "Deals inside the rep's 72 hours", value: s.repExclusive, unit: "count" });
  f.push({ key: "carter.highValue", label: "$20K+ deals inside the rep's 72 hours", value: s.highValueAtRisk, unit: "count" });
  f.push({ key: "carter.protected", label: "Signed deals still waiting on deposit or financing (rep keeps them)", value: s.protected, unit: "count" });
  f.push({ key: "carter.missedFollowUp", label: "Unsold deals where the rep missed the hour-48 call/text", value: s.missedFollowUp, unit: "count" });
  return f;
}

const DAY = 86_400_000;

export type AgentInput = { day: string; facts: Fact[]; snapshotId: string | null };

/** APEX: the Command Center snapshot (taken fresh, stored only if it changed), targets and open sales alerts. */
async function apexInput(userId: string | null, now: Date): Promise<AgentInput> {
  const snap = await takeSnapshot(userId, now);
  const [targets, alerts] = await Promise.all([
    loadTargets(azMonth(now)),
    db.businessAlert.findMany({ where: { status: "open" }, orderBy: [{ severity: "asc" }, { firstSeenAt: "asc" }], select: { id: true, rule: true, severity: true, title: true, link: true } }),
  ]);
  const extra = await scorecardFacts(now).catch((e) => { console.error("apex scorecard facts", e); return [] as Fact[]; });
  // Audit 2026-12-20: the 6 AM sales briefing goes out every day, even when the numbers didn't move. The date is a fact,
  // so a new day never matches yesterday's hash; a second run on the same day with the same facts still skips.
  const day = azDay(now);
  const today: Fact = { key: "briefing.day", label: "Briefing date (Arizona)", value: day, unit: "text" };
  return { day, facts: [today, ...apexFacts(snap.data as unknown as SalesSnapshot, targets, alerts, now), ...extra], snapshotId: snap.id };
}

/** ATLAS: open production jobs, crew visits in the next 14 days, permits, POs and finished jobs still owed. */
async function atlasInput(now: Date): Promise<AgentInput> {
  const ours = { jobberId: null, customer: { isTest: false } };
  const jobs = await db.job.findMany({
    where: { ...ours, stage: { is: { pipeline: "PRODUCTION", isWon: false, isLost: false } }, serviceCall: { is: null } },
    select: { id: true, number: true, stageEnteredAt: true, contractValue: true, customer: { select: { displayName: true } },
      stage: { select: { key: true, name: true, staleAfterDays: true } }, projectManager: { select: { name: true } } },
  });
  const ids = jobs.map((j) => j.id);
  const [visits, permits, pos, finished] = await Promise.all([
    db.visit.findMany({ where: { startAt: { gte: now, lt: new Date(now.getTime() + 14 * DAY) }, status: { not: "cancelled" }, job: ours },
      select: { id: true, jobId: true, startAt: true, endAt: true, allDay: true, job: { select: { number: true, customer: { select: { displayName: true } } } }, assignments: { select: { crewMemberId: true, crewMember: { select: { name: true } } } } } }),
    db.jobPermit.findMany({ where: { jobId: { in: ids }, status: { not: "approved" } }, select: { jobId: true, name: true, status: true, submittedAt: true } }),
    db.purchaseOrder.findMany({ where: { jobId: { in: ids }, status: { not: "cancelled" } }, select: { jobId: true, number: true, status: true, neededBy: true, deliveryNote: true, vendor: { select: { name: true } } } }),
    // Finished = in Completed/Payment Pending. Owed = invoice balance; no invoice at all is flagged separately.
    db.job.findMany({ where: { ...ours, stage: { is: { pipeline: "PRODUCTION", key: "payment_pending" } } },
      select: { id: true, number: true, customer: { select: { displayName: true } }, invoices: { where: { status: { notIn: ["void", "draft"] } }, select: { balance: true } } } }),
  ]);
  // Shadow readiness/handoff checks (ATLAS package Phase 1). A failure here never stops the report.
  const readiness = await atlasBoard(now).then(readinessFacts).catch((e) => { console.error("atlas readiness facts", e); return [] as Fact[]; });
  // Same as APEX (PR #371): the date is a fact, so the 6 AM report runs every day instead of skipping unchanged days.
  const day = azDay(now);
  const today: Fact = { key: "briefing.day", label: "Briefing date (Arizona)", value: day, unit: "text" };
  return {
    day, snapshotId: null,
    facts: [today, ...readiness, ...atlasFacts({
      now,
      jobs: jobs.map((j) => ({ id: j.id, number: j.number, customer: j.customer.displayName, stageKey: j.stage?.key ?? "", stageName: j.stage?.name ?? "", staleAfterDays: j.stage?.staleAfterDays ?? null,
        stageEnteredAt: j.stageEnteredAt, projectManager: j.projectManager?.name ?? null, contractValue: Number(j.contractValue) })),
      visits: visits.filter((v) => v.startAt).map((v) => ({ id: v.id, jobId: v.jobId, jobNumber: v.job?.number ?? null, customer: v.job?.customer.displayName ?? null, startAt: v.startAt!, endAt: v.endAt, allDay: v.allDay,
        crew: v.assignments.map((a) => a.crewMember.name), crewIds: v.assignments.map((a) => a.crewMemberId) })),
      permits,
      pos: pos.map((p) => ({ jobId: p.jobId, number: p.number, status: p.status, neededBy: p.neededBy, vendor: p.vendor?.name ?? null, deliveryNote: p.deliveryNote })),
      owed: finished.map((j) => ({ jobId: j.id, number: j.number, customer: j.customer.displayName, invoiced: j.invoices.length > 0,
        balance: Math.round(j.invoices.reduce((a, i) => a + Number(i.balance), 0) * 100) / 100 }))
        .filter((x) => !x.invoiced || x.balance > 0),
    })],
  };
}

/** Exhaustive on purpose (ATLAS package §2/T26): an unknown agent key is an error, never routed to ATLAS. */
export async function agentInput(key: AgentKey, userId: string | null, now = new Date()): Promise<AgentInput> {
  switch (key) {
    case "apex": return apexInput(userId, now);
    case "atlas": return atlasInput(now);
    default: { const never: never = key; throw new Error(`Unknown agent "${String(never)}"`); }
  }
}
