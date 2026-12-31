/**
 * Automations: rules like "a deal in Quote Presented with no activity for 72 hours moves to Rehash".
 * They run every hour (netlify/functions/run-automations.mts) and also when someone opens the pipeline or
 * leads page, at most every 10 minutes, so they keep working even if the hourly job is not set up.
 */
import { sweepCommissionMonths } from "./commission-months";
import { closeOverdueClocks, locateNewEvents } from "./events";
import { fillMiles } from "./event-miles";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { carterTick } from "./carter/live";
import { settleSignedDeals } from "./contracts";
import { moveDeal } from "./sales-flow";
import { refreshOpenLoans } from "./goodleap";
import { startInstallDays } from "./projects";
import { sweepReviewRequests } from "./reviews";
import { sweepConfirmations } from "./appointment-confirm";
import { sweepMorningAlerts } from "./rep-alerts";

const THROTTLE_MS = 10 * 60_000;

/** The key the hourly job sends; derived from AUTH_SECRET so there is no extra secret to set up. */
export const automationKey = () => createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-automations").digest("hex");
export function automationKeyOk(given: string | null) {
  if (!process.env.AUTH_SECRET || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(automationKey());
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * What keeps a deal from looking idle: something a person did (a rep's call, text, note, appointment, quote change), or
 * the customer reaching out. Things RyzeOS logs on its own (customer opened the quote, a Siro recording arrived, an
 * ArcSite or drawing note, a confirmation reply about the old appointment) don't reset the clock (David 2026-12-20:
 * deals with a sent quote weren't reaching Rehash).
 */
export const RESETS_IDLE = { OR: [{ userId: { not: null } }, { type: { in: ["quote_changes_requested", "quote_approved"] } }] };

/** Deals a rule would move right now: in its stage for at least `hours`, with nothing a person logged on them since. */
export async function dealsMatching(rule: { fromStageId: string; hours: number }, take = 200) {
  const cutoff = new Date(Date.now() - rule.hours * 3_600_000);
  return db.opportunity.findMany({ where: { stageId: rule.fromStageId, stageEnteredAt: { lte: cutoff }, customer: { isTest: false },
    activities: { none: { occurredAt: { gt: cutoff }, ...RESETS_IDLE } } }, select: { id: true }, take });
}

/** Deals past the rule's time that are being held because someone logged something recently, and what it was. */
export async function dealsHeld(rule: { fromStageId: string; hours: number }, take = 20) {
  const cutoff = new Date(Date.now() - rule.hours * 3_600_000);
  return db.opportunity.findMany({ where: { stageId: rule.fromStageId, stageEnteredAt: { lte: cutoff }, customer: { isTest: false },
    activities: { some: { occurredAt: { gt: cutoff }, ...RESETS_IDLE } } }, take, orderBy: { stageEnteredAt: "asc" },
    select: { id: true, customerId: true, customer: { select: { displayName: true } },
      activities: { where: { occurredAt: { gt: cutoff }, ...RESETS_IDLE }, orderBy: { occurredAt: "desc" }, take: 1,
        select: { type: true, body: true, occurredAt: true, user: { select: { name: true } } } } } });
}

export async function runAutomations(userId: string | null = null) {
  const rules = await db.automationRule.findMany({ where: { active: true, trigger: "stage_idle", action: "move_stage" } });
  const results: { rule: string; moved: number }[] = [];
  // Signed deals never wait in Rehash: Deposit Pending until the deposit is in, then Closed Won (David 2026-12-27).
  const signed = await settleSignedDeals().catch((e) => { console.error("signed deals", e); return 0; });
  if (signed) results.push({ rule: "Signed deals moved to Deposit Pending or Closed Won", moved: signed });
  for (const rule of rules) {
    let moved = 0;
    for (const d of await dealsMatching(rule)) {
      const r = await moveDeal(d.id, rule.toStageId, { userId, reason: `automation: ${rule.name}`, note: `no activity for ${rule.hours} hours` })
        .then(() => true).catch(() => false);
      if (r) moved++;
    }
    await db.automationRule.update({ where: { id: rule.id }, data: { lastRunAt: new Date(), runCount: { increment: moved } } });
    results.push({ rule: rule.name, moved });
  }
  // Carter: does nothing until the Owner turns him on (Command Center > Carter).
  const carter = await carterTick().catch((e) => { console.error("carter", e); return null; });
  if (carter?.taken) results.push({ rule: "Deals Carter took over", moved: carter.taken });
  // Events team: anyone still on the clock after their event closed is clocked out at closing time.
  const clocks = await closeOverdueClocks().catch((e) => { console.error("event clock-outs", e); return 0; });
  if (clocks) results.push({ rule: "Event clock-outs at closing", moved: clocks });
  // Events added in bulk: find each booth's spot from its address for the clock-out geofence.
  const located = await locateNewEvents().catch((e) => { console.error("event lookups", e); return 0; });
  if (located) results.push({ rule: "Event addresses found on the map", moved: located });
  // Brand ambassador mileage: days still without miles (the event's map spot or their home address came in later).
  const miled = await fillMiles().catch((e) => { console.error("event miles", e); return 0; });
  if (miled) results.push({ rule: "Brand ambassador miles worked out", moved: miled });
  // GoodLeap has no webhooks, so loan statuses are checked here (hourly).
  const loans = await refreshOpenLoans().catch((e) => { console.error("GoodLeap refresh", e); return 0; });
  if (loans) results.push({ rule: "GoodLeap loan status check", moved: loans });
  // Projects: a job moves to In Progress once its first crew visit has started.
  const started = await startInstallDays().catch((e) => { console.error("install day start", e); return 0; });
  if (started) results.push({ rule: "Jobs moved to In Progress on install day", moved: started });
  // Google review requests (NiceJob through Zapier): push what's due, expire what nobody picked up.
  const reviews = await sweepReviewRequests().catch((e) => { console.error("review requests", e); return 0; });
  if (reviews) results.push({ rule: "Google review requests sent to NiceJob", moved: reviews });
  // Day-before "please confirm" texts/emails (they also run every 15 minutes on their own; a second run sends nothing twice).
  const confirms = await sweepConfirmations().catch((e) => { console.error("appointment confirmations", e); return 0; });
  if (confirms) results.push({ rule: "Day-before appointment confirmations sent", moved: confirms });
  // Reps' morning appointment summary (also checked every 15 minutes; it only ever goes once a day).
  const morning = await sweepMorningAlerts().catch((e) => { console.error("morning appointment alerts", e); return 0; });
  if (morning) results.push({ rule: "Morning appointment alerts sent to reps", moved: morning });
  // Tiered commission: once a month is over, lock each rep's closing ratio and the rate it earned (true-ups follow on Payouts).
  const months = await sweepCommissionMonths().catch((e) => { console.error("commission months", e); return 0; });
  if (months) results.push({ rule: "Rep commission months locked", moved: months });
  await db.setting.upsert({ where: { key: "automations.lastRunAt" }, update: { value: new Date().toISOString() }, create: { key: "automations.lastRunAt", value: new Date().toISOString() } });
  return results;
}

/** Runs the automations if they have not run in the last 10 minutes. Never throws. */
export async function runAutomationsIfDue() {
  try {
    const last = await db.setting.findUnique({ where: { key: "automations.lastRunAt" } });
    if (last && Date.now() - new Date(String(last.value)).getTime() < THROTTLE_MS) return;
    await runAutomations();
  } catch (e) { console.error("automations", e); }
}
