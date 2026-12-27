import "server-only";
/**
 * Onyx "actions on command" (David, 2026-12-05): Onyx can book, move, mark ran / no sale, add tasks and notes, and send
 * "On my way". It never saves on its own. A propose_* tool only checks the request and shows the person a confirm card
 * (in voice mode Onyx asks out loud); nothing is saved until they tap Confirm or say yes. Then `perform` checks
 * everything again as that person and saves through the same functions the screens use, so customer texts, rep alerts,
 * deal stages, ArcSite/Siro pushes and the activity feed all fire as normal.
 *
 * Permissions follow the screens exactly: Calendar create/edit for appointments, Customers edit for notes, and
 * Sales Reps (own records only) only touch appointments they run, book themselves, and never change the rep.
 */
import { z } from "zod";
import { db } from "../db";
import { can } from "../permissions";
import { appointmentScope, customerScope } from "../scope";
import { checkClash, repDoubleBooked, rescheduleAppointment, setAppointmentStatus, APPOINTMENT_STATUS } from "../leads";
import { bookForCustomer } from "../book-customer";
import { createTask } from "../tasks";
import { debriefQuotes } from "@/lib/quote-send";
import { saveCheckin, type NoSaleInput } from "../no-sale";
import { OBJECTIONS, LIKELIHOOD } from "../qualify";
import { onMyWayMessage, onMyWayOpen, onMyWaySent, ETA_MINUTES, etaWords } from "../customer-messages";
import { listReps } from "../reps";
import { audit } from "../audit";
import { APP_REVIEW_EMAIL } from "../app-review";
import { PROPERTY_ORDER } from "../properties";
import { canManageAcademy } from "../academy-server";
import { factData, invalidateKnowledge, isTopic, topicLabel } from "../onyx-knowledge";
import type { AiSession } from "./tools";

const TZ = "America/Phoenix";
const day = /^\d{4}-\d{2}-\d{2}$/, hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
const id = z.string().min(1).max(40);

/** What a confirm card carries back to the server. Checked again in full before anything is saved. */
export const actionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("book_appointment"), customerId: id, day: z.string().regex(day), time: z.string().regex(hhmm), minutes: z.number().int().min(15).max(480).optional(),
    repId: id.nullable().optional(), notes: z.string().max(1000).optional(), source: z.string().max(60).optional() }),
  z.object({ kind: z.literal("move_appointment"), appointmentId: id, day: z.string().regex(day).optional(), time: z.string().regex(hhmm).optional(),
    repId: id.nullable().optional() }),
  z.object({ kind: z.literal("appointment_result"), appointmentId: id, status: z.enum(["ran", "no_show", "cancelled"]),
    checkin: z.object({ outcome: z.enum(["sold", "no_sale"]), decisionMakers: z.boolean().nullable().optional(), objection: z.string().max(20).nullable().optional(),
      objectionNote: z.string().max(500).nullable().optional(), followUpDay: z.string().regex(day).nullable().optional(), followUpTime: z.string().regex(hhmm).nullable().optional(),
      priceQuoted: z.number().min(0).max(10_000_000).nullable().optional(), likelihood: z.number().int().min(1).max(5).nullable().optional() }).optional() }),
  z.object({ kind: z.literal("add_task"), title: z.string().min(1).max(200), day: z.string().regex(day), time: z.string().regex(hhmm).optional(), notes: z.string().max(1000).optional(),
    customerId: id.nullable().optional(), assigneeIds: z.array(id).max(10).default([]) }),
  z.object({ kind: z.literal("add_note"), customerId: id, text: z.string().min(1).max(2000) }),
  z.object({ kind: z.literal("on_my_way"), appointmentId: id, minutes: z.number().int() }),
  z.object({ kind: z.literal("teach_fact"), topic: z.string().max(20), question: z.string().min(3).max(300), answer: z.string().min(1).max(4000), keywords: z.string().max(300).default("") }),
]);
export type OnyxAction = z.infer<typeof actionSchema>;

/** The confirm card: what will happen, in plain words. `spoken` is the question Onyx asks in voice mode. */
export type ActionCard = { action: OnyxAction; title: string; lines: string[]; warn?: string; confirm: string; spoken: string; createdAt: number };

class Refused extends Error {}
const refuse = (msg: string): never => { throw new Refused(msg); };

const when = (d: Date) => d.toLocaleString("en-US", { timeZone: TZ, weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const dayWords = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "short", day: "numeric" });
const at = (d: string, t: string) => new Date(`${d}T${t}:00-07:00`);
const azDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });
const azTime = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const addr = (p?: { street1: string | null; city: string | null } | null) => (p ? [p.street1, p.city].filter(Boolean).join(", ") || null : null);
const own = (s: AiSession) => s.user.role.ownRecordsOnly;
/** Refuses if the rep is off then. Another appointment at the same time is allowed: returns a heads-up line for the card. */
const clash = async (repId: string, start: Date, end: Date, exceptId?: string) => {
  try { await checkClash(repId, start, end, exceptId); } catch (e) { refuse((e as Error).message); }
  const other = await repDoubleBooked(repId, start, end, exceptId);
  return other ? `Heads-up: ${(await userName(repId)) ?? "that rep"} already has ${other} at that time. It will still be booked.` : undefined;
};

async function userName(userId: string | null | undefined) {
  if (!userId) return null;
  return (await db.user.findUnique({ where: { id: userId }, select: { name: true } }))?.name ?? null;
}

/** An appointment this person may change: Sales Reps only the ones they run (not ones they shadow), like the screens. */
async function apptFor(s: AiSession, appointmentId: string) {
  const a = await db.appointment.findFirst({ where: { id: appointmentId, AND: [appointmentScope(s), own(s) ? { assignedToId: s.user.id } : {}] },
    select: { id: true, type: true, status: true, startAt: true, endAt: true, assignedToId: true, customerId: true, assignedTo: { select: { name: true } },
      noSale: { select: { id: true } }, customer: { select: { id: true, displayName: true, firstName: true } } } });
  return a ?? refuse(own(s) ? "That isn't one of your appointments. You can only change appointments you're running." : "I couldn't find that appointment.");
}

/** Checks the request as this person and describes it. Throws a plain-words reason if they can't do it. */
export async function prepare(s: AiSession, a: OnyxAction): Promise<ActionCard> {
  const base = { action: a, createdAt: Date.now() };
  switch (a.kind) {
    case "book_appointment": {
      if (!can(s.perms, "scheduling", "create")) refuse("Your role can't book appointments.");
      const c = await db.customer.findFirst({ where: { id: a.customerId, mergedIntoId: null, AND: [customerScope(s)] },
        select: { id: true, displayName: true, leadSourceId: true, properties: { take: 1, orderBy: PROPERTY_ORDER, select: { street1: true, city: true } } } })
        ?? refuse(own(s) ? "That isn't one of your clients. Ask the office to book them." : "I couldn't find that customer.");
      const start = at(a.day, a.time), minutes = a.minutes ?? 90, end = new Date(start.getTime() + minutes * 60_000);
      if (start.getTime() < Date.now() - 5 * 60_000) refuse("That time has already passed.");
      if (own(s) && a.repId && a.repId !== s.user.id) refuse("Sales Reps book appointments for themselves only. Ask the office to book it for another rep.");
      const repId = own(s) ? s.user.id : a.repId ?? null;
      const double = repId ? await clash(repId, start, end) : undefined;
      const open = await db.opportunity.findFirst({ where: { customerId: c.id, stage: { isWon: false, isLost: false } }, select: { id: true } });
      if (!open && !c.leadSourceId && !a.source) refuse("This customer has no open deal and no lead source, so a new deal needs one. Ask which lead source (Events, Google LSA, Meta, Website or Referral).");
      const rep = await userName(repId);
      return { ...base, title: "Book appointment", confirm: "Book it",
        lines: [`Customer: ${c.displayName}`, `When: ${when(start)} (${minutes} min)`, `Rep: ${rep ?? "to be assigned"}`, ...(addr(c.properties[0]) ? [`Address: ${addr(c.properties[0])}`] : []), ...(a.notes ? [`Notes: ${a.notes}`] : [])],
        warn: [open ? null : `Starts a new deal for ${c.displayName}${a.source ? ` (lead source: ${a.source})` : ""}.`, double].filter(Boolean).join(" ") || undefined,
        spoken: `Book ${c.displayName} for ${when(start)}${rep ? ` with ${rep}` : ", rep to be assigned"}?` };
    }
    case "move_appointment": {
      if (!can(s.perms, "scheduling", "edit")) refuse("Your role can't change appointments.");
      const ap = await apptFor(s, a.appointmentId);
      if (!["scheduled", "confirmed"].includes(ap.status)) refuse("Only upcoming appointments can be moved.");
      const changeRep = a.repId !== undefined && (a.repId ?? null) !== ap.assignedToId;
      if (a.repId !== undefined && own(s)) refuse("Ask the office to change the rep.");
      if (!a.day && !a.time && !changeRep) refuse("Tell me the new day, time or rep.");
      const start = at(a.day ?? azDay(ap.startAt), a.time ?? azTime(ap.startAt));
      const end = new Date(start.getTime() + (ap.endAt.getTime() - ap.startAt.getTime()));
      const moved = start.getTime() !== ap.startAt.getTime();
      if (moved && start.getTime() < Date.now() - 5 * 60_000) refuse("That time has already passed.");
      const repId = changeRep ? a.repId ?? null : ap.assignedToId;
      const double = repId && (moved || changeRep) ? await clash(repId, start, end, ap.id) : undefined;
      const newRep = changeRep ? await userName(repId) : null;
      return { ...base, title: moved ? "Move appointment" : "Change rep", confirm: moved ? "Move it" : "Change rep",
        lines: [`Customer: ${ap.customer.displayName}`, ...(moved ? [`From: ${when(ap.startAt)}`, `To: ${when(start)}`] : [`When: ${when(ap.startAt)}`]),
          changeRep ? `Rep: ${ap.assignedTo?.name ?? "none"} → ${newRep ?? "no rep yet"}` : `Rep: ${ap.assignedTo?.name ?? "to be assigned"}`],
        warn: [moved ? "The customer gets the usual \"appointment moved\" message." : null, double].filter(Boolean).join(" ") || undefined,
        spoken: moved ? `Move ${ap.customer.displayName} from ${when(ap.startAt)} to ${when(start)}${changeRep ? ` with ${newRep ?? "no rep"}` : ""}?`
          : `Change the rep on ${ap.customer.displayName}'s appointment to ${newRep ?? "no rep"}?` };
    }
    case "appointment_result": {
      if (!can(s.perms, "scheduling", "edit")) refuse("Your role can't change appointments.");
      const ap = await apptFor(s, a.appointmentId);
      const lines = [`Customer: ${ap.customer.displayName}`, `Appointment: ${when(ap.startAt)}`, `Mark as: ${APPOINTMENT_STATUS[a.status]}`];
      let spoken = `Mark ${ap.customer.displayName}'s appointment as ${APPOINTMENT_STATUS[a.status].toLowerCase()}`;
      const ck = a.checkin;
      if (ck) {
        if (a.status !== "ran" || ap.type !== "sales") refuse("The sold / no-sale check-in is only for sales appointments that ran.");
        if (ap.noSale) refuse("This appointment's check-in is already in.");
        if (ck.outcome === "sold") { lines.push("Result: Sold"); spoken += ", sold"; }
        else {
          if (can(s.perms, "quotes", "edit") && (await debriefQuotes(ap.id)).length) refuse("There's a draft quote for this customer that the debrief sends or holds. Tell them to do this debrief on the customer's page or in the How did it go? pop-up.");
          if (ck.decisionMakers == null) refuse("Ask: were both decision makers there?");
          if (!ck.objection || !(ck.objection in OBJECTIONS)) refuse(`Ask for the main objection: ${Object.entries(OBJECTIONS).map(([k, v]) => `${k} (${v})`).join(", ")}.`);
          if (ck.objection === "other" && !ck.objectionNote?.trim()) refuse("Ask what the objection was, in their words.");
          if (ck.followUpDay === undefined) refuse("Ask: is a follow-up scheduled, and when? (or none)");
          const obj = ck.objection === "other" ? ck.objectionNote!.trim() : OBJECTIONS[ck.objection as keyof typeof OBJECTIONS];
          lines.push(`Result: No sale (${obj})`, `Both decision makers there: ${ck.decisionMakers ? "Yes" : "No"}`,
            `Follow-up: ${ck.followUpDay ? (ck.followUpTime ? when(at(ck.followUpDay, ck.followUpTime)) : dayWords(at(ck.followUpDay, "12:00"))) + " (task for the rep)" : "none"}`,
            ...(ck.priceQuoted ? [`Price quoted: $${Math.round(ck.priceQuoted).toLocaleString("en-US")}`] : []),
            ...(ck.likelihood ? [`Likely to close: ${ck.likelihood}/5 (${LIKELIHOOD[ck.likelihood as keyof typeof LIKELIHOOD]})`] : []));
          spoken += `, no sale because ${obj.toLowerCase()}${ck.followUpDay ? `, with a follow-up ${dayWords(at(ck.followUpDay, "12:00"))}` : ""}`;
        }
      } else if (ap.status === a.status) refuse(`It's already marked ${APPOINTMENT_STATUS[a.status].toLowerCase()}.`);
      return { ...base, title: ck ? "Appointment result" : `Mark ${APPOINTMENT_STATUS[a.status].toLowerCase()}`, confirm: "Save", lines, spoken: `${spoken}?`,
        warn: a.status === "ran" && ap.type === "sales" && !ck && !ap.noSale ? "The sold / no-sale check-in will still be waiting on the customer page." : undefined };
    }
    case "add_task": {
      if (a.customerId && !(await db.customer.count({ where: { id: a.customerId, AND: [customerScope(s)] } }))) refuse("You can't add tasks for that client.");
      const c = a.customerId ? await db.customer.findUnique({ where: { id: a.customerId }, select: { displayName: true } }) : null;
      const people = a.assigneeIds.length ? await db.user.findMany({ where: { id: { in: a.assigneeIds }, active: true, deletedAt: null }, select: { id: true, name: true } }) : [];
      if (people.length !== new Set(a.assigneeIds).size) refuse("I couldn't find one of those teammates.");
      const due = a.time ? when(at(a.day, a.time)) : dayWords(at(a.day, "12:00"));
      return { ...base, title: "Add task", confirm: "Add task",
        lines: [`Task: ${a.title}`, `Due: ${due}`, ...(c ? [`Customer: ${c.displayName}`] : []), `For: ${["you", ...people.filter((p) => p.id !== s.user.id).map((p) => p.name)].join(", ")}`, ...(a.notes ? [`Notes: ${a.notes}`] : [])],
        spoken: `Add a task "${a.title}" due ${due}${c ? ` for ${c.displayName}` : ""}?` };
    }
    case "add_note": {
      if (!can(s.perms, "customers", "edit")) refuse("Your role can't add notes to customers.");
      const c = await db.customer.findFirst({ where: { id: a.customerId, AND: [customerScope(s)] }, select: { displayName: true } }) ?? refuse("You can't add notes for that customer.");
      return { ...base, title: "Add note", confirm: "Save note", lines: [`Customer: ${c.displayName}`, `Note: ${a.text}`], spoken: `Add this note to ${c.displayName}: ${a.text}?` };
    }
    case "on_my_way": {
      if (!can(s.perms, "scheduling", "edit")) refuse("Your role can't send \"On my way\".");
      if (!(ETA_MINUTES as readonly number[]).includes(a.minutes)) refuse("Pick 15, 30 or 45 minutes, or 1 hour.");
      const ap = await apptFor(s, a.appointmentId);
      if (!onMyWayOpen(ap)) refuse("\"On my way\" only works on the day of the appointment, while it's still scheduled.");
      const sent = ((await onMyWaySent([ap.id]))[ap.id] ?? []).filter((p) => !p.channels.startsWith("not sent"));
      const name = ap.customer.firstName?.trim() || ap.customer.displayName;
      return { ...base, title: "Send \"On my way\"", confirm: "Send it",
        lines: [`Customer: ${ap.customer.displayName}`, `Appointment: ${when(ap.startAt)}`, `ETA: about ${etaWords(a.minutes)}`],
        warn: sent.length ? `Already sent at ${sent[0].sentAt.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" })}. This sends an update.` : `Texts and/or emails ${name} (Settings > Customer messages).`,
        spoken: `Text ${name} that you're about ${etaWords(a.minutes)} away?` };
    }
    case "teach_fact": {
      if (!canManageAcademy(s.user.role.key)) refuse("Only an Owner or Admin can teach Onyx. Ask a manager to add it.");
      if (!isTopic(a.topic)) refuse("Pick a topic: turf, pavers, gravel, walls, pergolas, kitchens, fire, lighting, irrigation, plants, arizona or business.");
      return { ...base, title: "Teach Onyx", confirm: "Save it", lines: [`Topic: ${topicLabel(a.topic)}`, `Question: ${a.question}`, `Answer: ${a.answer}`],
        warn: "Saved as a Ryze standard. Every rep's Onyx will answer with it. Edit it any time in Ryze Academy > Manage > Teach Onyx.",
        spoken: `Save this for everyone: ${a.question} ${a.answer}?` };
    }
  }
}

export type ActionResult = { ok: string; link?: string; warn?: string; customerId?: string };

/** Saves a confirmed action. Checks everything again first, as the person confirming. */
export async function perform(s: AiSession, a: OnyxAction): Promise<ActionResult> {
  await prepare(s, a);
  const uid = s.user.id;
  switch (a.kind) {
    case "book_appointment": {
      const start = at(a.day, a.time);
      const { appointment, customer } = await bookForCustomer(s, { customerId: a.customerId, startAt: start, minutes: a.minutes ?? 90, repId: a.repId ?? null, notes: a.notes ?? null, source: a.source ?? null, from: "Onyx" });
      const rep = await userName(appointment.assignedToId);
      return { ok: `Booked ${customer.displayName} for ${when(start)}${rep ? ` with ${rep}` : ", rep to be assigned"}.`, link: `/customers/${customer.id}`, customerId: customer.id };
    }
    case "move_appointment": {
      const ap = await apptFor(s, a.appointmentId);
      const start = at(a.day ?? azDay(ap.startAt), a.time ?? azTime(ap.startAt));
      const repArg = a.repId === undefined || own(s) ? undefined : a.repId;
      const u = await rescheduleAppointment(ap.id, start, repArg, uid, { note: start.getTime() !== ap.startAt.getTime() ? `Appointment moved from ${when(ap.startAt)} to ${when(start)} (by Onyx)` : undefined });
      const rep = await userName(u.assignedToId);
      return { ok: `${ap.customer.displayName} is now ${when(start)}${rep ? ` with ${rep}` : ", rep to be assigned"}.`, link: `/customers/${ap.customerId}`, customerId: ap.customerId };
    }
    case "appointment_result": {
      const ap = await apptFor(s, a.appointmentId);
      if (ap.status !== a.status) await setAppointmentStatus(ap.id, a.status, uid);
      if (a.checkin) await saveCheckin(ap.id, a.checkin as NoSaleInput, uid);
      const what = a.checkin ? (a.checkin.outcome === "sold" ? "ran and sold" : "ran, no sale") : APPOINTMENT_STATUS[a.status].toLowerCase();
      return { ok: `${ap.customer.displayName}'s appointment is marked ${what}.${a.checkin?.followUpDay ? " The follow-up task is on the rep's list." : ""}`, link: `/customers/${ap.customerId}`, customerId: ap.customerId };
    }
    case "add_task": {
      const t = await createTask({ title: a.title, day: a.day, time: a.time, notes: a.notes, customerId: a.customerId ?? null, assigneeIds: a.assigneeIds }, uid);
      return { ok: `Task added: ${t.title}.`, link: t.customerId ? `/customers/${t.customerId}` : "/schedule", customerId: t.customerId ?? undefined };
    }
    case "add_note": {
      const n = await db.activity.create({ data: { type: "note", body: a.text.trim(), customerId: a.customerId, userId: uid } });
      await audit(uid, "activity", n.id, "create", { customerId: a.customerId, from: "onyx" });
      return { ok: "Note saved.", link: `/customers/${a.customerId}`, customerId: a.customerId };
    }
    case "on_my_way": {
      const r = await onMyWayMessage(a.appointmentId, a.minutes, uid, true);
      if (r.error) refuse(r.error);
      const ap = await db.appointment.findUnique({ where: { id: a.appointmentId }, select: { customerId: true } });
      return { ok: r.ok ?? "Sent.", warn: r.warn, customerId: ap?.customerId, link: ap ? `/customers/${ap.customerId}` : undefined };
    }
    case "teach_fact": {
      const f = await db.onyxFact.create({ data: { ...factData(a), source: "ryze", status: "live", reviewed: true, createdById: uid, updatedById: uid } });
      await audit(uid, "onyx_fact", f.id, "create", { from: "onyx" });
      invalidateKnowledge();
      return { ok: "Got it. Onyx will use that from now on.", link: `/academy/manage/onyx/${f.id}` };
    }
  }
}

/** Plain reason for anything that went wrong, for the card and for Onyx. */
export const reason = (e: unknown) => (e instanceof Error && e.message ? e.message : "That didn't save. Try again.");

/* ───────── Matching names the person says to real people ───────── */

/** A rep by (part of) their name, from the people who can run sales appointments. */
export async function findRep(name: string) {
  const reps = await listReps();
  return pickByName(reps, name, "rep");
}
/** A teammate by (part of) their name, for tasks. */
export async function findUser(name: string) {
  const users = await db.user.findMany({ where: { active: true, deletedAt: null, email: { not: APP_REVIEW_EMAIL } }, select: { id: true, name: true } });
  return pickByName(users, name, "teammate");
}
function pickByName<T extends { id: string; name: string }>(people: T[], raw: string, what: string): T {
  const q = raw.trim().toLowerCase();
  const exact = people.filter((p) => p.name.toLowerCase() === q);
  if (exact.length === 1) return exact[0];
  const first = people.filter((p) => p.name.toLowerCase().split(/\s+/)[0] === q);
  if (first.length === 1) return first[0];
  const part = people.filter((p) => p.name.toLowerCase().includes(q));
  if (part.length === 1) return part[0];
  if (part.length > 1) refuse(`More than one ${what} matches "${raw}": ${part.map((p) => p.name).join(", ")}. Ask which one.`);
  return refuse(`No ${what} called "${raw}".${what === "rep" ? ` Reps: ${people.map((p) => p.name).join(", ")}.` : ""}`);
}
