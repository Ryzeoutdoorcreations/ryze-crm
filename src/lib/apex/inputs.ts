import "server-only";
/**
 * Apex scorecard inputs from RyzeOS data (rolling 30 days ending `asOf`). Reuses the leaderboard's sale rule (`counted`:
 * signed contract that still counts, test customers never) so Apex never disagrees with Reports about what a sale is.
 *
 * Where RyzeOS has no exact field yet, the proxy is written next to it and shown on the screen:
 *  - "Completed" = the appointment's booked end (endAt) on a sales appointment not cancelled / no-show.
 *  - Punctuality, MOD and follow-up are only measured from the day RyzeOS started recording them (like Reports › On time),
 *    so older appointments don't count as misses.
 */
import { db } from "../db";
import { counted, leaderboardFor } from "../leaderboard";
import { APP_REVIEW_EMAIL } from "../app-review";
import { isOnTime } from "../appointment-start";
import { evaluateCycle, TRACKING_START } from "../carter/cycle";
import type { Ratio, RepInputs } from "./score";

const DAY = 86_400_000;
const MIN = 60_000;
export const WINDOW_DAYS = 30;
/** When follow-up and MOD started being measurable (see carter/cycle.ts TRACKING_START). */
export const APEX_TRACKING_START = TRACKING_START;

const ON_MY_WAY_PREFIX = (id: string) => `omw:${id}:`;

export type RepData = { id: string; name: string; inputs: RepInputs; discount: { sold: number; repDiscounted: number; managerApproved: number; dollars: number; avgPct: number };
  notes: string[] };

export async function apexInputs(asOf = new Date()): Promise<RepData[]> {
  const from = new Date(asOf.getTime() - WINDOW_DAYS * DAY);
  const span = { gte: from, lt: asOf };
  const reps = await db.user.findMany({ where: { active: true, deletedAt: null, email: { not: APP_REVIEW_EMAIL }, role: { key: "sales_rep" } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  if (!reps.length) return [];
  const ids = reps.map((r) => r.id);
  const board = await leaderboardFor(span);

  const [appts, firstStart, firstOmw, contracts, tasks] = await Promise.all([
    db.appointment.findMany({ where: { type: "sales", assignedToId: { in: ids }, startAt: { gte: from, lt: asOf }, customer: { isTest: false } },
      orderBy: { startAt: "asc" },
      select: { id: true, status: true, startAt: true, endAt: true, startedAt: true, assignedToId: true, customerId: true, opportunityId: true,
        noSale: { select: { createdAt: true, outcome: true, modCall: true } },
        opportunity: { select: { ownerId: true, contracts: { where: counted({ lt: new Date("9999-12-31T00:00:00Z") }), select: { signedAt: true } } } } } }),
    db.appointment.findFirst({ where: { startedAt: { not: null } }, orderBy: { startedAt: "asc" }, select: { startedAt: true } }),
    db.customerMessage.findFirst({ where: { kind: "on_my_way" }, orderBy: { sentAt: "asc" }, select: { sentAt: true } }),
    db.contract.findMany({ where: { ...counted(span), opportunity: { ...counted(span).opportunity, ownerId: { in: ids } } },
      select: { opportunity: { select: { ownerId: true, modCall: true } }, quote: { select: { total: true, discount: true, discountApprovedById: true } } } }),
    db.task.findMany({ where: { dueAt: { gte: from, lt: asOf }, customerId: { not: null }, customer: { isTest: false },
      OR: [{ followUp: { not: null } }, { title: { startsWith: "Follow up with" } }],
      AND: [{ OR: [{ assignees: { some: { userId: { in: ids } } } }, { createdById: { in: ids }, assignees: { none: {} } }] }] },
      select: { id: true, dueAt: true, createdAt: true, customerId: true, createdById: true, assignees: { select: { userId: true } } } }),
  ]);

  const custIds = [...new Set([...appts.map((a) => a.customerId), ...tasks.map((t) => t.customerId!)])];
  const [calls, texts, omws] = await Promise.all([
    db.activity.findMany({ where: { customerId: { in: custIds }, userId: { in: ids }, type: { in: ["call", "contact_attempt"] }, occurredAt: { gte: from } },
      select: { customerId: true, userId: true, occurredAt: true, body: true } }),
    db.textMessage.findMany({ where: { customerId: { in: custIds }, userId: { in: ids }, direction: "out", sentAt: { gte: from } }, select: { customerId: true, userId: true, sentAt: true } }),
    db.customerMessage.findMany({ where: { kind: "on_my_way", OR: appts.map((a) => ({ ref: { startsWith: ON_MY_WAY_PREFIX(a.id) } })) }, select: { ref: true, sentAt: true } }),
  ]);
  const isCall = (b: string | null) => !b?.startsWith("Sent a text") && !b?.startsWith("Sent an email");
  const callsOf = (rep: string, cust: string) => calls.filter((c) => c.userId === rep && c.customerId === cust && isCall(c.body)).map((c) => c.occurredAt);
  const textsOf = (rep: string, cust: string) => [...texts.filter((t) => t.userId === rep && t.customerId === cust).map((t) => t.sentAt),
    ...calls.filter((c) => c.userId === rep && c.customerId === cust && c.body?.startsWith("Sent a text")).map((c) => c.occurredAt)];

  // From the Arizona day the button was first used (same as Reports › On time).
  const azDayStart = (d: Date) => new Date(d.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }) + "T00:00:00-07:00");
  const punctualSince = firstStart?.startedAt ? azDayStart(firstStart.startedAt) : null;
  const omwSince = firstOmw?.sentAt ? azDayStart(firstOmw.sentAt) : null;
  const out: RepData[] = [];

  for (const rep of reps) {
    const b = board.find((r) => r.id === rep.id);
    const mine = appts.filter((a) => a.assignedToId === rep.id);
    const notes: string[] = [];

    // Reschedule chains count once: a cancelled / no-show appointment with a later one on the same deal is dropped.
    const final = mine.filter((a) => !(["cancelled", "no_show"].includes(a.status) && a.opportunityId && mine.some((x) => x.opportunityId === a.opportunityId && x.startAt > a.startAt)));
    const sat = final.filter((a) => !["cancelled", "no_show"].includes(a.status) && a.startAt < asOf);
    // Won = the last sat appointment on a deal signed after it started (appointment date for conversion).
    const wonIds = new Set<string>();
    for (const a of sat) {
      const signed = a.opportunity?.contracts.map((c) => c.signedAt!).filter((d) => d >= new Date(a.startAt.getTime() - 12 * 3600_000)) ?? [];
      if (!signed.length) continue;
      const later = sat.some((x) => x.opportunityId === a.opportunityId && x.startAt > a.startAt && x.startAt <= signed[0]);
      if (!later) wonIds.add(a.id);
    }
    const soldBy = (a: (typeof sat)[number], limit: Date) => !!a.opportunity?.contracts.some((c) => c.signedAt! <= limit);
    const completed = sat.filter((a) => a.endAt <= asOf);

    // Punctuality: started within 5 minutes of the booked time, of completed appointments since Start existed. Not started = not on time.
    const pTrack = punctualSince ? completed.filter((a) => a.startAt >= punctualSince) : [];
    const punctuality: Ratio = punctualSince ? { done: pTrack.filter((a) => a.startedAt && isOnTime(a.startAt, a.startedAt)).length, required: pTrack.length } : { done: 0, required: null, note: "Start appointment not used yet" };
    // On My Way: tapped before the booked start.
    const oTrack = omwSince ? completed.filter((a) => a.startAt >= omwSince) : [];
    const onMyWay: Ratio = omwSince ? { done: oTrack.filter((a) => omws.some((m) => m.ref.startsWith(ON_MY_WAY_PREFIX(a.id)) && m.sentAt <= a.startAt)).length, required: oTrack.length } : { done: 0, required: null, note: "On my way not used yet" };
    // Debrief within 15 minutes of the end. Signed at the appointment (RyzeOS doesn't ask then) counts as done.
    const debrief: Ratio = { done: completed.filter((a) => (a.noSale && a.noSale.createdAt.getTime() <= a.endAt.getTime() + 15 * MIN) || soldBy(a, new Date(a.endAt.getTime() + 15 * MIN))).length, required: completed.length };

    // MOD: every unsold completed appointment (from the no-sale debrief question) + sold deals with a rep discount over 10%.
    const unsold = completed.filter((a) => a.endAt >= APEX_TRACKING_START && !soldBy(a, new Date(a.endAt.getTime() + 15 * MIN)));
    const myContracts = contracts.filter((c) => c.opportunity?.ownerId === rep.id);
    const pctOf = (q: { total: unknown; discount: unknown }) => { const d = Number(q.discount), t = Number(q.total); return d > 0 && t + d > 0 ? (d / (t + d)) * 100 : 0; };
    const bigDiscount = myContracts.filter((c) => c.quote && pctOf(c.quote) > 10);
    const modDone = unsold.filter((a) => a.noSale?.modCall === "answered" || a.noSale?.modCall === "no_answer").length + bigDiscount.filter((c) => c.opportunity?.modCall === true).length;
    const mod: Ratio = { done: modDone, required: unsold.length + bigDiscount.length };

    // Follow-up: (a) the hour-48 call (+ text if unanswered) after each unsold appointment, (b) each scheduled follow-up task.
    let fuDone = 0, fuReq = 0;
    for (const a of unsold) {
      if (a.endAt.getTime() + 48 * 3600_000 > asOf.getTime()) continue; // not due yet
      const callsAfter = callsOf(rep.id, a.customerId).filter((d) => d >= a.endAt).sort((x, y) => +x - +y);
      const textsAfter = textsOf(rep.id, a.customerId).filter((d) => callsAfter[0] && d >= callsAfter[0]).sort((x, y) => +x - +y);
      const c = evaluateCycle({ completedAt: a.endAt, value: 0, repCallAt: callsAfter[0] ?? null, repTextAfterCallAt: textsAfter[0] ?? null }, asOf);
      if (c.followUp === "pending") continue;
      fuReq++; if (c.followUp === "compliant") fuDone++;
    }
    for (const t of tasks.filter((t) => t.dueAt >= APEX_TRACKING_START && (t.assignees.some((x) => x.userId === rep.id) || (!t.assignees.length && t.createdById === rep.id)))) {
      fuReq++;
      const ev = [...callsOf(rep.id, t.customerId!), ...textsOf(rep.id, t.customerId!)];
      if (ev.some((d) => d >= t.createdAt && d.getTime() <= t.dueAt.getTime() + 60 * MIN)) fuDone++;
    }
    const followUp: Ratio = { done: fuDone, required: fuReq };

    if (punctualSince && punctualSince > from) notes.push(`Punctuality counted since ${punctualSince.toLocaleDateString("en-US", { timeZone: "America/Phoenix" })}`);
    if (APEX_TRACKING_START > from) notes.push("Follow-up calls and MOD on unsold appointments counted since Dec 20, 2026");

    const repDiscounted = myContracts.filter((c) => c.quote && Number(c.quote.discount) > 0 && (!c.quote.discountApprovedById || c.quote.discountApprovedById === rep.id)).length;
    const managerApproved = myContracts.filter((c) => c.quote && Number(c.quote.discount) > 0 && c.quote.discountApprovedById && c.quote.discountApprovedById !== rep.id).length;
    const discounted = myContracts.filter((c) => c.quote && Number(c.quote.discount) > 0);
    out.push({
      id: rep.id, name: rep.name, notes,
      inputs: { revenue: b?.revenue ?? 0, sales: b?.sales ?? 0, avgTicket: b?.avgSale ?? 0, won: wonIds.size, scheduled: final.filter((a) => a.startAt < asOf).length, sits: sat.length,
        followUp, punctuality, onMyWay, debrief, mod },
      discount: { sold: myContracts.length, repDiscounted, managerApproved, dollars: Math.round(discounted.reduce((a, c) => a + Number(c.quote!.discount), 0)),
        avgPct: discounted.length ? Math.round((discounted.reduce((a, c) => a + pctOf(c.quote!), 0) / discounted.length) * 10) / 10 : 0 },
    });
  }
  return out;
}
