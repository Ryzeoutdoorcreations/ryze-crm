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
  /** No sale (Apex, 2026-12-20): called the MOD before leaving? answered / no_answer (tried) / none, who, and why not. */
  noSaleMod?: { result: "answered" | "no_answer" | "none"; byId?: string | null; note?: string | null } | null;
};

export { NO_SALE_MOD } from "./no-sale-mod";
import { NO_SALE_MOD } from "./no-sale-mod";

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
  let mod: { modCall: string; modCallById: string | null; modCallNote: string | null } | null = null;
  if (p.noSaleMod) {
    const r = p.noSaleMod.result;
    if (!(r in NO_SALE_MOD)) throw new Error("Did you call the MOD before leaving?");
    let byId: string | null = null;
    if (r !== "none") {
      if (!p.noSaleMod.byId) throw new Error("Who did you call?");
      if (!(await modPeople()).some((x) => x.id === p.noSaleMod!.byId)) throw new Error("Pick who you called.");
      byId = p.noSaleMod.byId;
    }
    const note = p.noSaleMod.note?.trim() || null;
    if (r === "none" && !note) throw new Error("Say why there was no MOD call.");
    mod = { modCall: r, modCallById: byId, modCallNote: note };
  }
  await db.noSaleReport.create({ data: { appointmentId, opportunityId: a.opportunityId, repId, outcome: "no_sale", decisionMakers: p.decisionMakers,
    objection: p.objection, objectionNote: p.objectionNote?.trim() || null, followUpAt, priceQuoted: p.priceQuoted ?? null, likelihood, createdById: userId, ...(mod ?? {}) } });
  const lines = [`No sale: ${objText}`, p.objection !== "other" && p.objectionNote?.trim() ? `(${p.objectionNote.trim()})` : null,
    p.decisionMakers ? "· both decision makers were there" : "· not both decision makers",
    followUpAt ? `· follow-up ${azWhen(followUpAt, hasTime)}` : "· no follow-up scheduled",
    p.priceQuoted ? `· quoted $${p.priceQuoted.toLocaleString("en-US", { maximumFractionDigits: 0 })}` : null,
    likelihood ? `· ${likelihood}/5 likely to close` : null,
    mod ? `· MOD: ${NO_SALE_MOD[mod.modCall as keyof typeof NO_SALE_MOD].toLowerCase()}${mod.modCallNote ? ` (${mod.modCallNote})` : ""}` : null].filter(Boolean).join(" ");
  await db.activity.create({ data: { type: "no_sale", body: lines, customerId: a.customerId, opportunityId: a.opportunityId, userId } });
  if (followUpAt) {
    // The follow-up lands on the rep's to-dos (home screen and Calendar) and on the deal's next action.
    const task = await db.task.create({ data: { title: `Follow up with ${a.customer.displayName}`, notes: `No-sale follow-up. Objection: ${objText}`, dueAt: followUpAt, hasTime,
      customerId: a.customerId, createdById: userId, assignees: { create: [{ userId: repId }] } } });
    await db.activity.create({ data: { type: "task", body: `Task added: Follow up with ${a.customer.displayName} (due ${azWhen(followUpAt, hasTime)})`, customerId: a.customerId, userId } });
    await audit(userId, "task", task.id, "create", { customerId: a.customerId, assignees: [repId], from: "no_sale" });
    if (a.opportunityId) await db.opportunity.update({ where: { id: a.opportunityId }, data: { nextActionAt: followUpAt, nextActionNote: `Follow up (no sale: ${objText})` } });
  }
  await audit(userId, "appointment", appointmentId, "checkin", { outcome: "no_sale", objection: p.objection, mod: mod?.modCall ?? null });
}

/**
 * How far back the pop-up still asks (David 2026-12-16: reps were snoozing it until it went away, so it now keeps asking
 * until the debrief is done; a week back covers a rep who was off for a few days).
 */
const POPUP_HOURS = 7 * 24;
/** "Remind me in 30 min" works once per appointment; after that the pop-up can't be put off (David 2026-12-16). */
export const SNOOZE_MIN = 30;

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
      select: { id: true, status: true, startAt: true, endAt: true, checkinSnoozedAt: true, customerId: true, customer: { select: { displayName: true } },
        opportunity: { select: { quotes: { where: { status: { notIn: ["archived", "lost"] } }, orderBy: { updatedAt: "desc" }, take: 1, select: { total: true } } } } } }),
    db.appointment.findFirst({ where: { ...base, status: { in: ["scheduled", "confirmed", "ran"] }, endAt: { gt: now, lte: new Date(now.getTime() + 14 * 3_600_000) } },
      orderBy: { endAt: "asc" }, select: { endAt: true } }),
  ]);
  // Signed, MOD call not answered yet: the pop-up asks that on its own until it is (David 2026-12-16, 2026-12-28).
  const [mod, people] = await Promise.all([modCallsDue(repId, now), modPeople()]);
  return {
    mod, people,
    items: due.map((a) => ({ id: a.id, ran: a.status === "ran", over: a.endAt <= now,
      snoozedUntil: a.checkinSnoozedAt ? new Date(a.checkinSnoozedAt.getTime() + SNOOZE_MIN * 60_000).toISOString() : null, customerId: a.customerId, customer: a.customer.displayName,
      when: `${a.startAt.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }) === now.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }) ? "" : `${a.startAt.toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric" })}, `}${a.startAt.toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" })} – ${a.endAt.toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" })}`,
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

/** The rep's one "remind me in 30 min" on an appointment's debrief. A second one is refused. */
export async function snoozeCheckin(appointmentId: string) {
  const r = await db.appointment.updateMany({ where: { id: appointmentId, checkinSnoozedAt: null }, data: { checkinSnoozedAt: new Date() } });
  if (!r.count) throw new Error("You already used your 30-minute reminder. Please finish the debrief now.");
}

/**
 * 9 PM (Arizona) alert to Owner, Admins and Sales Managers listing today's sales appointments that are over with no debrief
 * (David 2026-12-16). Once a day: the day is claimed with a Setting row first.
 */
export async function sweepMissingCheckins(now = new Date()) {
  const TZ = "America/Phoenix";
  const hhmm = now.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
  if (hhmm < "21:00") return 0;
  const day = now.toLocaleDateString("en-CA", { timeZone: TZ });
  const start = new Date(`${day}T00:00:00-07:00`);
  const appts = await db.appointment.findMany({
    where: { type: "sales", noSale: null, status: { in: ["scheduled", "confirmed", "ran"] }, startAt: { gte: start }, endAt: { lte: now }, assignedToId: { not: null }, customer: { isTest: false }, ...notSigned },
    orderBy: { startAt: "asc" }, select: { assignedTo: { select: { name: true } }, customer: { select: { displayName: true } } } });
  if (!appts.length) return 0;
  const claimed = await db.setting.create({ data: { key: `checkins.missingSent:${day}`, value: { at: now.toISOString() } } }).then(() => true, () => false);
  if (!claimed) return 0;
  const byRep = new Map<string, string[]>();
  for (const a of appts) byRep.set(a.assignedTo!.name, [...(byRep.get(a.assignedTo!.name) ?? []), a.customer.displayName]);
  const managers = await db.user.findMany({ where: { active: true, deletedAt: null, role: { key: { in: ["owner", "general_manager", "sales_manager"] } } }, select: { id: true } });
  const { notify } = await import("./notifications");
  await notify(managers.map((m) => m.id), "appointment", {
    title: `📝 ${appts.length} debrief${appts.length === 1 ? "" : "s"} missing from today`,
    body: [...byRep].map(([rep, cs]) => `${rep}: ${cs.join(", ")}`).join("\n"),
    url: "/reports?tab=quality", tag: `checkins-missing-${day}`,
  }, { alert: "checkin_missing" }).catch((e) => console.error("missing check-in alert failed", e));
  return appts.length;
}
