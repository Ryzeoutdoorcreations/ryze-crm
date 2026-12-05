/**
 * The rep's check-in after a sales appointment ran (David, 2026-12-05). Sold, or no sale with: were both decision makers
 * there, the objection, is a follow-up scheduled (a task for the rep on that day), price quoted and how likely it still closes.
 */
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { OBJECTIONS, type Objection } from "./qualify";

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
};

const azWhen = (d: Date, hasTime: boolean) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric", ...(hasTime ? { hour: "numeric", minute: "2-digit" } : {}) });

export async function saveCheckin(appointmentId: string, p: NoSaleInput, userId: string) {
  const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId }, include: { customer: { select: { id: true, displayName: true } }, noSale: { select: { id: true } } } });
  if (a.noSale) throw new Error("This appointment's check-in is already in.");
  const repId = a.assignedToId ?? userId;
  if (p.outcome === "sold") {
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
