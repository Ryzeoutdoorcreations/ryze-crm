/**
 * The rep's check-in after a sales appointment ran (David, 2026-12-05). Sold, or no sale with: were both decision makers
 * there, the objection, is a follow-up scheduled (a task for the rep on that day), price quoted and how likely it still closes.
 */
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { OBJECTIONS, type Objection } from "./qualify";
import { modCallsDue, modPeople, saveModCall } from "./mod-call";

/** How far back a ran appointment still asks for a check-in. */
export const CHECKIN_DAYS = 30;

/**
 * Sales appointments that ran in the last 30 days, have no check-in yet, and whose deal hasn't signed (a signed
 * contract answers "did it close" on its own). Pass a rep to get only theirs.
 */
export function checkinsDueWhere(repId?: string): Prisma.AppointmentWhereInput {
  return {
    type: "sales", status: "ran", noSale: null, startAt: { gte: new Date(Date.now() - CHECKIN_DAYS * 86_400_000), lt: new Date() },
    customer: { isTest: false }, ...(repId ? { assignedToId: repId } : {}),
    opportunity: { stage: { isWon: false }, contracts: { none: { signedAt: { not: null }, status: { not: "void" } } } },
  };
}

export type NoSaleInput = {
  outcome: "sold" | "no_sale";
  decisionMakers?: boolean | null; objection?: string | null; objectionNote?: string | null;
  followUpDay?: string | null; followUpTime?: string | null; priceQuoted?: number | null; likelihood?: number | null;
  /** Sold: closed with a MOD call? (src/lib/mod-call.ts) */
  modCall?: boolean | null; modCallById?: string | null;
};

const azWhen = (d: Date, hasTime: boolean) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric", ...(hasTime ? { hour: "numeric", minute: "2-digit" } : {}) });

export async function saveCheckin(appointmentId: string, p: NoSaleInput, userId: string) {
  const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId }, include: { customer: { select: { id: true, displayName: true } }, noSale: { select: { id: true } } } });
  if (a.noSale) throw new Error("This appointment's check-in is already in.");
  const repId = a.assignedToId ?? userId;
  if (p.outcome === "sold") {
    if (typeof p.modCall === "boolean" && !a.opportunityId) throw new Error("This appointment has no deal to save the MOD call on.");
    if (p.modCall && !p.modCallById) throw new Error("Who took the MOD call?");
    if (typeof p.modCall === "boolean" && a.opportunityId) await saveModCall(a.opportunityId, p.modCall, p.modCallById ?? null, userId);
    await db.noSaleReport.create({ data: { appointmentId, opportunityId: a.opportunityId, repId, outcome: "sold", createdById: userId } });
    await audit(userId, "appointment", appointmentId, "checkin", { outcome: "sold" });
    return;
  }
  if (p.decisionMakers == null) throw new Error("Were both decision makers there?");
  if (!p.objection || !(p.objection in OBJECTIONS)) throw new Error("Pick the main objection.");
  if (p.objection === "other" && !p.objectionNote?.trim()) throw new Error("Type what the objection was.");
  if (p.followUpDay === undefined) throw new Error("Is a follow-up scheduled?");
  let followUpAt: Date | null = null;
  const hasTime = !!p.followUpTime && /^\d{2}:\d{2}$/.test(p.followUpTime);
  if (p.followUpDay !== null) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.followUpDay)) throw new Error("Pick the follow-up date.");
    followUpAt = new Date(`${p.followUpDay}T${hasTime ? p.followUpTime : "12:00"}:00-07:00`);
  }
  const likelihood = p.likelihood && p.likelihood >= 1 && p.likelihood <= 5 ? Math.round(p.likelihood) : null;
  const objText = p.objection === "other" ? p.objectionNote!.trim() : OBJECTIONS[p.objection as Objection];
  await db.noSaleReport.create({ data: { appointmentId, opportunityId: a.opportunityId, repId, outcome: "no_sale", decisionMakers: p.decisionMakers,
    objection: p.objection, objectionNote: p.objectionNote?.trim() || null, followUpAt, priceQuoted: p.priceQuoted ?? null, likelihood, createdById: userId } });
  const lines = [`No sale: ${objText}`, p.objection !== "other" && p.objectionNote?.trim() ? `(${p.objectionNote.trim()})` : null,
    p.decisionMakers ? "· both decision makers were there" : "· not both decision makers",
    followUpAt ? `· follow-up ${azWhen(followUpAt, hasTime)}` : "· no follow-up scheduled",
    p.priceQuoted ? `· quoted $${p.priceQuoted.toLocaleString("en-US", { maximumFractionDigits: 0 })}` : null,
    likelihood ? `· ${likelihood}/5 likely to close` : null].filter(Boolean).join(" ");
  await db.activity.create({ data: { type: "no_sale", body: lines, customerId: a.customerId, opportunityId: a.opportunityId, userId } });
  if (followUpAt) {
    // The follow-up lands on the rep's to-dos (home screen and Calendar) and on the deal's next action.
    const task = await db.task.create({ data: { title: `Follow up with ${a.customer.displayName}`, notes: `No-sale follow-up. Objection: ${objText}`, dueAt: followUpAt, hasTime,
      customerId: a.customerId, createdById: userId, assignees: { create: [{ userId: repId }] } } });
    await db.activity.create({ data: { type: "task", body: `Task added: Follow up with ${a.customer.displayName} (due ${azWhen(followUpAt, hasTime)})`, customerId: a.customerId, userId } });
    await audit(userId, "task", task.id, "create", { customerId: a.customerId, assignees: [repId], from: "no_sale" });
    if (a.opportunityId) await db.opportunity.update({ where: { id: a.opportunityId }, data: { nextActionAt: followUpAt, nextActionNote: `Follow up (no sale: ${objText})` } });
  }
  await audit(userId, "appointment", appointmentId, "checkin", { outcome: "no_sale", objection: p.objection });
}

/** The pop-up and phone alert only ask about appointments from roughly the last day; older ones wait on the home screen list. */
const POPUP_HOURS = 18;

/** Not signed yet: a signed contract answers "did it close" on its own. */
const notSigned: Prisma.AppointmentWhereInput = { opportunity: { stage: { isWon: false }, contracts: { none: { signedAt: { not: null }, status: { not: "void" } } } } };

/**
 * The rep's own sales appointments from today that are over (or that they just marked Ran) and still need "How did it go?".
 * Shown as a pop-up on every screen (src/components/after-appointment-popup.tsx), David 2026-12-09: it has to come up as
 * soon as the rep is done. Ones not marked Ran or No-show yet ask "Did it run?" first. `nextEndAt` is when the next one
 * of today's ends, so the open app can check again right then.
 */
export async function afterAppointmentPopup(repId: string, now = new Date()) {
  const base: Prisma.AppointmentWhereInput = { type: "sales", assignedToId: repId, noSale: null, customer: { isTest: false }, ...notSigned };
  const [due, next] = await Promise.all([
    db.appointment.findMany({ where: { ...base, status: { in: ["scheduled", "confirmed", "ran"] }, startAt: { gte: new Date(now.getTime() - POPUP_HOURS * 3_600_000), lte: now } },
      orderBy: { startAt: "asc" }, take: 5,
      select: { id: true, status: true, startAt: true, endAt: true, customerId: true, customer: { select: { displayName: true } },
        opportunity: { select: { quotes: { where: { status: { notIn: ["archived", "lost"] } }, orderBy: { updatedAt: "desc" }, take: 1, select: { total: true } } } } } }),
    db.appointment.findFirst({ where: { ...base, status: { in: ["scheduled", "confirmed", "ran"] }, endAt: { gt: now, lte: new Date(now.getTime() + 14 * 3_600_000) } },
      orderBy: { endAt: "asc" }, select: { endAt: true } }),
  ]);
  // Signed in the last 3 days, MOD call not answered yet (David 2026-12-16): the pop-up asks that on its own.
  const [mod, people] = await Promise.all([modCallsDue(repId, now), modPeople()]);
  return {
    mod, people,
    items: due.map((a) => ({ id: a.id, ran: a.status === "ran", over: a.endAt <= now, customerId: a.customerId, customer: a.customer.displayName,
      when: `${a.startAt.toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" })} – ${a.endAt.toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" })}`,
      price: a.opportunity?.quotes[0] ? Number(a.opportunity.quotes[0].total) : null })),
    nextEndAt: next?.endAt.toISOString() ?? null,
  };
}

/**
 * Phone alert to the rep when their sales appointment is over and the check-in isn't in (David 2026-12-09), so it pops up
 * even with RyzeOS closed. Rides along with the 15-minute appointment check. Each appointment is alerted once.
 */
export async function sweepCheckinAlerts(now = new Date()) {
  const { notify } = await import("./notifications");
  const appts = await db.appointment.findMany({
    where: { type: "sales", checkinAlertAt: null, noSale: null, assignedToId: { not: null }, status: { in: ["scheduled", "confirmed", "ran"] },
      endAt: { lte: now, gte: new Date(now.getTime() - 2 * 3_600_000) }, customer: { isTest: false }, assignedTo: { active: true, deletedAt: null }, ...notSigned },
    select: { id: true, status: true, assignedToId: true, customerId: true, customer: { select: { displayName: true } } }, take: 200 });
  let sent = 0;
  for (const a of appts) {
    const claimed = await db.appointment.updateMany({ where: { id: a.id, checkinAlertAt: null }, data: { checkinAlertAt: now } });
    if (!claimed.count) continue;
    await notify([a.assignedToId!], "appointment", {
      title: `📝 How did it go with ${a.customer.displayName}?`.slice(0, 120),
      body: a.status === "ran" ? "Tap to do the quick check-in: sold or no sale." : "Your appointment is over. Tap to mark it Ran or No-show and do the quick check-in.",
      url: `/customers/${a.customerId}#checkins`, tag: `checkin-${a.id}`,
    }, { alert: "appt_checkin" }).catch((e) => console.error("check-in alert failed", e));
    sent++;
  }
  return sent;
}
