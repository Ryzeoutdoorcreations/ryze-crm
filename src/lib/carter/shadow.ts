import "server-only";
/**
 * Carter shadow board (David 2026-12-20: build now, but automated outbound customer contact stays OFF). For every unsold
 * sales appointment in the last 120 days it works out, from RyzeOS data, what the shared rules would do: rep's 72 hours,
 * would-transfer, high-value at risk, the rep's follow-up compliance, and Carter's next checkpoint and permitted contact
 * time. It changes nothing: no ownership moves, no tasks cancelled, no texts or calls, no payouts.
 */
import { db } from "../db";
import { counted } from "../leaderboard";
import { CADENCE_DAYS, evaluateCycle, nextContactTime, type Cycle } from "./cycle";

const DAY = 86_400_000;
export const SHADOW_DAYS = 120;

export type ShadowRow = {
  appointmentId: string; opportunityId: string | null; customerId: string; customer: string; rep: string | null; value: number;
  repId: string | null; completedAt: Date; cycle: Cycle; optedOut: boolean;
  carter: { day: number; nextCheckpoint: number | null; nextAllowed: Date | null } | null;
};

/** `only`: just this deal, practice customers included. */
export async function carterShadow(now = new Date(), only?: string) {
  const from = new Date(now.getTime() - SHADOW_DAYS * DAY);
  const appts = await db.appointment.findMany({
    where: { type: "sales", status: { notIn: ["cancelled", "no_show"] }, endAt: { gte: from, lte: now }, ...(only ? { opportunityId: only } : { customer: { isTest: false }, opportunityId: { not: null } }) },
    orderBy: { endAt: "desc" },
    select: { id: true, endAt: true, customerId: true, opportunityId: true, assignedToId: true, assignedTo: { select: { name: true } },
      customer: { select: { displayName: true, textOptOut: true } },
      opportunity: { select: { value: true, lostReason: true, stage: { select: { isLost: true, isWon: true, name: true } },
        // every live signed contract, deposit in or not (a sale counts once the deposit is in, David 2026-12-20)
        contracts: { where: { ...counted({ lt: new Date("9999-12-31T00:00:00Z") }), depositInAt: undefined }, orderBy: { signedAt: "asc" }, take: 1,
          select: { signedAt: true, depositInAt: true } },
        quotes: { where: { status: { notIn: ["archived"] } }, orderBy: { updatedAt: "desc" }, take: 1, select: { total: true } } } } },
  });
  // Latest appointment per deal only (a new completed appointment starts a new cycle).
  const seen = new Set<string>();
  const latest = appts.filter((a) => (seen.has(a.opportunityId!) ? false : (seen.add(a.opportunityId!), true)));
  const custIds = [...new Set(latest.map((a) => a.customerId))];
  const oppIds = latest.map((a) => a.opportunityId!);
  const [calls, texts, nextAppts, nextTasks] = await Promise.all([
    db.activity.findMany({ where: { customerId: { in: custIds }, type: { in: ["call", "contact_attempt", "note"] }, occurredAt: { gte: from } }, select: { customerId: true, userId: true, occurredAt: true, body: true, type: true } }),
    db.textMessage.findMany({ where: { customerId: { in: custIds }, direction: "out", userId: { not: null }, sentAt: { gte: from } }, select: { customerId: true, userId: true, sentAt: true } }),
    db.appointment.findMany({ where: { opportunityId: { in: oppIds }, startAt: { gt: now }, status: { notIn: ["cancelled", "no_show"] } }, select: { opportunityId: true, assignedToId: true, startAt: true } }),
    db.task.findMany({ where: { customerId: { in: custIds }, completedAt: null, dueAt: { gt: now } }, select: { customerId: true, createdById: true, dueAt: true, assignees: { select: { userId: true } } } }),
  ]);

  const rows: ShadowRow[] = latest.map((a) => {
    const o = a.opportunity!;
    const rep = a.assignedToId;
    const mineAfter = calls.filter((c) => c.customerId === a.customerId && c.userId === rep && c.occurredAt >= a.endAt);
    const touches = [...mineAfter.map((c) => c.occurredAt), ...texts.filter((t) => t.customerId === a.customerId && t.userId === rep && t.sentAt >= a.endAt).map((t) => t.sentAt)];
    const repLastTouchAt = touches.length ? new Date(Math.max(...touches.map((d) => d.getTime()))) : null;
    const ahead = [...nextAppts.filter((x) => x.opportunityId === a.opportunityId && x.assignedToId === rep).map((x) => x.startAt),
      ...nextTasks.filter((t) => t.customerId === a.customerId && (t.createdById === rep || t.assignees.some((x) => x.userId === rep))).map((t) => t.dueAt)];
    const repNextAt = ahead.length ? new Date(Math.min(...ahead.map((d) => d.getTime()))) : null;
    const callsAfter = calls.filter((c) => c.type !== "note" && c.customerId === a.customerId && c.userId === rep && c.occurredAt >= a.endAt && !c.body?.startsWith("Sent a")).map((c) => c.occurredAt).sort((x, y) => +x - +y);
    const answered = calls.some((c) => c.type !== "note" && c.customerId === a.customerId && c.userId === rep && c.occurredAt >= a.endAt && c.body?.startsWith("Talked"));
    const textsAfter = [...texts.filter((t) => t.customerId === a.customerId && t.userId === rep).map((t) => t.sentAt),
      ...calls.filter((c) => c.customerId === a.customerId && c.userId === rep && c.body?.startsWith("Sent a text")).map((c) => c.occurredAt)]
      .filter((d) => callsAfter[0] && d >= callsAfter[0]).sort((x, y) => +x - +y);
    const value = Number(o.quotes[0]?.total ?? 0) || Number(o.value);
    // A sale counts once the deposit is in (David 2026-12-20). Signed but no deposit yet = "protected": the rep keeps it
    // and Carter waits. Reporting uses the same rule (leaderboard `counted`).
    const k = o.contracts[0];
    const cycle = evaluateCycle({
      completedAt: a.endAt, value, soldAt: k?.depositInAt ?? null,
      pending: k && !k.depositInAt && k.signedAt ? { since: k.signedAt } : null,
      closedReason: o.stage.isLost ? (o.lostReason || o.stage.name) : null,
      repCallAt: callsAfter[0] ?? null, repTextAfterCallAt: textsAfter[0] ?? null, callAnswered: answered, repLastTouchAt, repNextAt,
    }, now);
    let carter: ShadowRow["carter"] = null;
    if (cycle.state === "would_transfer" && cycle.cutoff) {
      const day = Math.floor((now.getTime() - cycle.cutoff.getTime()) / DAY) + 1;
      const next = CADENCE_DAYS.find((d) => d >= day) ?? null;
      carter = { day, nextCheckpoint: next, nextAllowed: a.customer.textOptOut || next == null ? null : nextContactTime(new Date(Math.max(now.getTime(), cycle.cutoff.getTime() + (next - 1) * DAY))) };
    }
    return { appointmentId: a.id, opportunityId: a.opportunityId, customerId: a.customerId, customer: a.customer.displayName, rep: a.assignedTo?.name ?? null,
      repId: rep, value, completedAt: a.endAt, cycle, optedOut: a.customer.textOptOut, carter };
  });

  const by = (s: Cycle["state"]) => rows.filter((r) => r.cycle.state === s);
  const transfer = by("would_transfer");
  return {
    rows,
    summary: {
      repExclusive: by("rep_exclusive").length, wouldTransfer: transfer.length, wouldTransferValue: Math.round(transfer.reduce((a, r) => a + r.value, 0)),
      completed90: transfer.filter((r) => r.carter && r.carter.day > 90).length,
      sold: by("sold").length, protected: by("protected").length, closed: by("closed").length, hold: by("hold").length,
      highValueAtRisk: rows.filter((r) => r.cycle.highValue && r.cycle.state === "rep_exclusive").length,
      missedFollowUp: rows.filter((r) => r.cycle.followUp === "missed" && r.cycle.state !== "sold" && r.cycle.state !== "protected").length,
    },
  };
}
