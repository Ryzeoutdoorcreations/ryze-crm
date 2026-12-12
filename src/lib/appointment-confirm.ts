/**
 * Day-before appointment confirmations (David 2026-12-03). Ryze used to call or text every customer the day before to
 * confirm. Now, at 9 AM Arizona time the day before, the customer gets a text and an email with a private link
 * (ryzeos.net/a/<token>) where they tap Confirm or Reschedule. Anyone who hasn't answered by 12 PM gets it again at 12:30 PM.
 *
 *  - Confirm marks the appointment Confirmed (same as the office tapping Confirm), which moves the lead to Confirmed.
 *  - Reschedule shows open times from the Open slots board. Picking one moves the appointment there (or, if the setting says
 *    so, sends the office the request instead), and the office gets a 🔔. A moved appointment loses its rep and goes back
 *    to Booked (not confirmed), so the office confirms it and assigns a rep again. "None of these work" asks the office to call.
 *
 * Settings › Automations has the on/off switch, the three times and which appointment types get it. The wording is in
 * Settings › Customer messages ("Please confirm"). Runs every 15 minutes (netlify/functions/appointment-confirmations.mts)
 * and with the hourly automations. Everything is safe to run twice: each send is claimed before it goes out.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { audit } from "./audit";
import { siteUrl } from "./email";
import { notify } from "./notifications";
import { confirmRequestMessage } from "./customer-messages";
import { rescheduleAppointment, setAppointmentStatus } from "./leads";
import { moveDeal, salesStage } from "./sales-flow";
import { pushAppointmentToSiroQuietly } from "./siro";
import { areaFor, outOfTownAreas, slotBoard, slotConfig, timeLabel } from "./open-slots";
import { addDay, azAt, todayAz, TZ } from "./events";

const KEY = "appointments.confirm";
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export type ConfirmConfig = {
  enabled: boolean;
  /** First message, the day before (Arizona time) */
  sendAt: string;
  /** If they haven't answered by this time... */
  answerBy: string;
  /** ...send it again at this time */
  resendAt: string;
  /** Arrival window in minutes, shown in the booked/confirm texts as "between 4pm-5pm" (David 2026-12-08, like Jobber). */
  arrivalWindow: number;
  /** Appointment types that get it (sales = design appointment) */
  types: string[];
  /** When the customer picks a new open time: move the appointment there, or send the office the request */
  onPick: "move" | "office";
};

export const DEFAULT_CONFIRM: ConfirmConfig = { enabled: true, sendAt: "09:00", answerBy: "12:00", resendAt: "12:30", arrivalWindow: 60, types: ["sales"], onPick: "move" };
export const CONFIRM_TYPES: Record<string, string> = { sales: "Design (sales) appointments", measure: "Measure visits", service: "Service visits" };
/** No first message after this time: someone booked late in the evening for tomorrow is left to the office. */
export const LAST_FIRST_SEND = "20:00";
/** How far ahead the customer can pick a new time, and the least notice. */
const PICK_DAYS = 10, PICK_NOTICE_HOURS = 3;

export function normalizeConfirm(v: Partial<ConfirmConfig> | null | undefined): ConfirmConfig {
  const t = (x: unknown, d: string) => (typeof x === "string" && HHMM.test(x) ? x : d);
  const c = { ...DEFAULT_CONFIRM, ...(v ?? {}) };
  const types = Array.isArray(c.types) ? c.types.filter((x) => x in CONFIRM_TYPES) : DEFAULT_CONFIRM.types;
  const sendAt = t(c.sendAt, DEFAULT_CONFIRM.sendAt);
  let answerBy = t(c.answerBy, DEFAULT_CONFIRM.answerBy), resendAt = t(c.resendAt, DEFAULT_CONFIRM.resendAt);
  if (answerBy <= sendAt) answerBy = sendAt;
  if (resendAt < answerBy) resendAt = answerBy;
  const w = Number(c.arrivalWindow), arrivalWindow = Number.isFinite(w) && w >= 0 && w <= 240 ? Math.round(w) : DEFAULT_CONFIRM.arrivalWindow;
  return { enabled: c.enabled !== false, sendAt, answerBy, resendAt, arrivalWindow, types, onPick: c.onPick === "office" ? "office" : "move" };
}

export async function confirmConfig() {
  return normalizeConfirm((await db.setting.findUnique({ where: { key: KEY } }))?.value as Partial<ConfirmConfig> | undefined);
}

export async function saveConfirmConfig(c: Partial<ConfirmConfig>, userId: string) {
  const value = normalizeConfirm(c);
  await db.setting.upsert({ where: { key: KEY }, update: { value, updatedById: userId }, create: { key: KEY, value, updatedById: userId } });
  await audit(userId, "setting", KEY, "update", value);
  return value;
}

const azHHMM = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
export const whenWords = (d: Date) => d.toLocaleString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
export const confirmLink = (token: string) => `${siteUrl()}/a/${token}`;

/** The confirmation row for an appointment, made if missing, and started over if the appointment has moved since. */
async function confirmationFor(a: { id: string; startAt: Date; confirmation: { id: string; startAt: Date } | null }) {
  if (a.confirmation && a.confirmation.startAt.getTime() === a.startAt.getTime()) return db.appointmentConfirmation.findUniqueOrThrow({ where: { id: a.confirmation.id } });
  if (a.confirmation) return db.appointmentConfirmation.update({ where: { id: a.confirmation.id },
    data: { startAt: a.startAt, firstSentAt: null, resentAt: null, response: null, respondedAt: null, newStartAt: null, note: null } });
  return db.appointmentConfirmation.upsert({ where: { appointmentId: a.id }, update: {},
    create: { appointmentId: a.id, startAt: a.startAt, token: randomBytes(9).toString("base64url") } });
}

/**
 * Sends what's due right now: the first message from the send time until 8 PM for tomorrow's appointments that are still
 * Scheduled (not confirmed yet), and the second try from the resend time to those who got the first one by the answer-by
 * time and still haven't answered. Returns how many messages went out.
 */
export async function sweepConfirmations(now = new Date()) {
  const cfg = await confirmConfig();
  if (!cfg.enabled || !cfg.types.length) return 0;
  const today = todayAz(now), hhmm = azHHMM(now);
  if (hhmm < cfg.sendAt) return 0;
  const tomorrow = addDay(today, 1);
  const appts = await db.appointment.findMany({
    // Unconfirmed issued ones still get the texts: if the customer confirms, the ⚠ tag comes off.
    where: { type: { in: cfg.types }, OR: [{ status: "scheduled" }, { status: "confirmed", unconfirmedIssued: true }], startAt: { gte: azAt(tomorrow, "00:00"), lt: azAt(addDay(tomorrow, 1), "00:00") }, customer: { isTest: false } },
    select: { id: true, startAt: true, confirmation: { select: { id: true, startAt: true } } }, orderBy: { startAt: "asc" } });
  let sent = 0;
  for (const a of appts) {
    try {
      const c = await confirmationFor(a);
      if (c.response) continue; // they answered (e.g. asked the office to call): nothing more to send
      if (!c.firstSentAt) {
        if (hhmm >= LAST_FIRST_SEND) continue;
        // Claim it first, so two runs at once can't both send.
        const claim = await db.appointmentConfirmation.updateMany({ where: { id: c.id, firstSentAt: null }, data: { firstSentAt: now } });
        if (claim.count) { await confirmRequestMessage(a.id, 1, confirmLink(c.token)); sent++; }
      } else if (!c.resentAt && hhmm >= cfg.resendAt && hhmm < LAST_FIRST_SEND && c.firstSentAt <= azAt(today, cfg.answerBy)) {
        const claim = await db.appointmentConfirmation.updateMany({ where: { id: c.id, resentAt: null, response: null }, data: { resentAt: now } });
        if (claim.count) { await confirmRequestMessage(a.id, 2, confirmLink(c.token)); sent++; }
      }
    } catch (e) { console.error("appointment confirmation", a.id, e); }
  }
  return sent;
}

// ───────────── The customer's page (/a/<token>) ─────────────

export async function confirmationByToken(token: string) {
  if (!/^[\w-]{6,40}$/.test(token)) return null;
  return db.appointmentConfirmation.findUnique({ where: { token }, include: { appointment: { select: {
    id: true, type: true, status: true, unconfirmedIssued: true, startAt: true, endAt: true, assignedToId: true, opportunityId: true,
    assignedTo: { select: { id: true, name: true, jobTitle: true, photoAt: true, active: true } },
    customer: { select: { id: true, displayName: true, firstName: true, billingStreet1: true, billingCity: true, properties: { take: 1, select: { street1: true, city: true } } } } } } } });
}
export type ConfirmationView = NonNullable<Awaited<ReturnType<typeof confirmationByToken>>>;

/** Upcoming and still on (not ran, no-show or cancelled). */
export const stillOpen = (a: { status: string; startAt: Date }, now = new Date()) => ["scheduled", "confirmed"].includes(a.status) && a.startAt > now;

/** Open times the customer can move to: the Open slots board for the next 10 days, at least 3 hours out, not their own time.
 *  A Tucson (out-of-town) customer gets the Tucson board's times. */
export async function pickableSlots(current: Date, now = new Date(), city?: string | null) {
  const area = areaFor(await outOfTownAreas(), city);
  const board = await slotBoard({ ...(await slotConfig(area)), daysAhead: PICK_DAYS }, now, area);
  const earliest = now.getTime() + PICK_NOTICE_HOURS * 3_600_000;
  return board.map((d) => ({ date: d.date, slots: d.slots.filter((s) => s.open > 0).map((s) => ({ time: s.time, label: timeLabel(s.time), iso: azAt(d.date, s.time).toISOString() }))
    .filter((s) => new Date(s.iso).getTime() >= earliest && new Date(s.iso).getTime() !== current.getTime()) })).filter((d) => d.slots.length);
}

/** People who handle the schedule (setters, office, managers) plus the appointment's rep. */
async function office(repId: string | null) {
  const people = await db.user.findMany({ where: { active: true, deletedAt: null, role: { key: { in: ["setter", "office", "owner", "general_manager", "sales_manager"] } } }, select: { id: true } });
  return [...people.map((u) => u.id), ...(repId ? [repId] : [])];
}
const calUrl = (d: Date) => `/calendar?day=${d.toLocaleDateString("en-CA", { timeZone: TZ })}`;
const who = (c: { firstName: string | null; displayName: string }) => c.displayName;

/** Every answer from the confirmation link also goes on the client's Notes tab (dated, from "System"), so the office sees it there (Ron 2026-12-10). */
async function profileNote(a: { customer: { id: string }; opportunityId: string | null }, body: string, text?: string | null) {
  await db.activity.create({ data: { type: "note", customerId: a.customer.id, opportunityId: a.opportunityId, body: `Confirmation reply: ${body}${text ? `\nThey wrote: "${text}"` : ""}` } })
    .catch((e) => console.error("confirmation note", e));
}

export type ConfirmResult = { ok: true; message: string } | { ok: false; error: string };

export async function customerConfirm(token: string): Promise<ConfirmResult> {
  const c = await confirmationByToken(token);
  if (!c) return { ok: false, error: "This link isn't working anymore. Please call us." };
  const a = c.appointment;
  if (!stillOpen(a)) return { ok: false, error: "This appointment isn't on the schedule anymore. Please call us if you'd like to book again." };
  if (a.status === "scheduled" || a.unconfirmedIssued) {
    await setAppointmentStatus(a.id, "confirmed", null, { note: `✅ ${who(a.customer)} confirmed the ${whenWords(a.startAt)} appointment from the confirmation link` });
  }
  await db.appointmentConfirmation.update({ where: { id: c.id }, data: { response: "confirmed", respondedAt: new Date(), startAt: a.startAt } });
  await profileNote(a, `✅ Confirmed their ${whenWords(a.startAt)} appointment.`);
  await audit(null, "appointment", a.id, "customer_confirmed", { token: c.id });
  return { ok: true, message: "confirmed" };
}

/** The customer picked a new open time. Moves the appointment there (keeping the rep if they're free) or asks the office. */
export async function customerReschedule(token: string, iso: string, note: string): Promise<ConfirmResult> {
  const c = await confirmationByToken(token);
  if (!c) return { ok: false, error: "This link isn't working anymore. Please call us." };
  const a = c.appointment;
  if (!stillOpen(a)) return { ok: false, error: "This appointment isn't on the schedule anymore. Please call us." };
  const open = (await pickableSlots(a.startAt, undefined, a.customer.properties[0]?.city || a.customer.billingCity)).flatMap((d) => d.slots);
  const pick = open.find((s) => s.iso === iso);
  if (!pick) return { ok: false, error: "Sorry, that time was just taken. Please pick another one." };
  const at = new Date(pick.iso), cfg = await confirmConfig(), name = who(a.customer), text = note.trim().slice(0, 500) || null;
  const from = whenWords(a.startAt), to = whenWords(at);

  // Ron + David (2026-12-10): a customer who moves their own appointment goes back to Booked with no rep, so the office
  // confirms the new time and assigns a rep again (reps are assigned the night before).
  let moved = false;
  if (cfg.onPick === "move") {
    const note1 = `📅 ${name} moved their appointment from ${from} to ${to} using the confirmation link. Back to Booked so the office can confirm it`;
    try { await rescheduleAppointment(a.id, at, null, null, { note: note1 }); moved = true; } catch (e) { console.error("customer reschedule", e); }
  }
  if (moved) await backToBooked(a).catch((e) => console.error("unconfirm after move", e));
  // Moved to today or tomorrow: the day-before message already went out, so it isn't sent again (the office calls instead).
  // Moved further out: the day-before message goes out again before the new date.
  const soon = moved && at.toLocaleDateString("en-CA", { timeZone: TZ }) <= addDay(todayAz(), 1);
  await db.appointmentConfirmation.update({ where: { id: c.id }, data: { response: moved ? "rescheduled" : "requested", respondedAt: new Date(), newStartAt: at, note: text, ...(soon ? { startAt: at } : {}) } });
  if (!moved) await db.activity.create({ data: { type: "appointment", customerId: a.customer.id, opportunityId: a.opportunityId,
    body: `📅 ${name} asked to move their ${from} appointment to ${to} (from the confirmation link). Move it on the calendar and let them know.${text ? `\nThey wrote: ${text}` : ""}` } });
  await profileNote(a, moved ? `📅 Moved their appointment from ${from} to ${to}. Back to Booked with no rep, so it needs a rep again.`
    : `📅 Can't make ${from} and asked to move to ${to}. Move it on the calendar and let them know.`, text);
  await audit(null, "appointment", a.id, moved ? "customer_rescheduled" : "customer_reschedule_request", { from: a.startAt.toISOString(), to: pick.iso });
  await notify(await office(a.assignedToId), "appointment", moved
    ? { title: `📅 ${name} rescheduled`, body: `Moved from ${from} to ${to}. Back to Booked with no rep: confirm it and assign a rep.${text ? ` "${text}"` : ""}`, url: calUrl(at), tag: `resched-${a.id}` }
    : { title: `📅 ${name} wants a new time`, body: `Asked to move ${from} to ${to}. Move it on the calendar and let them know.${text ? ` "${text}"` : ""}`, url: calUrl(a.startAt), tag: `resched-${a.id}` }, { alert: "appt_customer", own: [a.assignedToId] })
    .catch((e) => console.error("reschedule alert", e));
  return { ok: true, message: moved ? to : `requested:${to}` };
}

/** After a customer moves their appointment: not confirmed anymore (Unconfirmed issued tag off too), and a Confirmed lead goes back to Booked. */
async function backToBooked(a: { id: string; status: string; unconfirmedIssued: boolean; opportunityId: string | null }) {
  if (a.status === "confirmed" || a.unconfirmedIssued) {
    await db.appointment.update({ where: { id: a.id }, data: { status: "scheduled", unconfirmedIssued: false } });
    await pushAppointmentToSiroQuietly(a.id);
  }
  if (!a.opportunityId) return;
  const opp = await db.opportunity.findUnique({ where: { id: a.opportunityId }, select: { stage: { select: { key: true } } } });
  if (opp?.stage.key === "appt_confirmed") await moveDeal(a.opportunityId, (await salesStage("appt_scheduled")).id, { userId: null, reason: "customer moved their appointment" });
}

/** None of the open times work: ask the office to call. */
export async function customerCallMe(token: string, note: string): Promise<ConfirmResult> {
  const c = await confirmationByToken(token);
  if (!c) return { ok: false, error: "This link isn't working anymore. Please call us." };
  const a = c.appointment;
  if (!stillOpen(a)) return { ok: false, error: "This appointment isn't on the schedule anymore. Please call us." };
  const text = note.trim().slice(0, 500) || null, name = who(a.customer), when = whenWords(a.startAt);
  await db.appointmentConfirmation.update({ where: { id: c.id }, data: { response: "call_me", respondedAt: new Date(), note: text } });
  await db.activity.create({ data: { type: "appointment", customerId: a.customer.id, opportunityId: a.opportunityId,
    body: `📞 ${name} needs a different time for their ${when} appointment and asked us to call (from the confirmation link).${text ? `\nThey wrote: ${text}` : ""}` } });
  await profileNote(a, `📞 Can't make ${when} and asked us to call about a new time.`, text);
  await audit(null, "appointment", a.id, "customer_call_me", { note: text });
  await notify(await office(a.assignedToId), "appointment",
    { title: `📞 ${name} needs a new time`, body: `Can't make ${when} and asked for a call.${text ? ` "${text}"` : ""}`, url: `/customers/${a.customer.id}`, tag: `resched-${a.id}` }, { alert: "appt_customer", own: [a.assignedToId] })
    .catch((e) => console.error("call me alert", e));
  return { ok: true, message: "call_me" };
}

// ───────────── Settings › Automations: tomorrow at a glance ─────────────

export const RESPONSE_LABEL: Record<string, string> = { confirmed: "Confirmed", rescheduled: "Moved to a new time", requested: "Asked for a new time", call_me: "Asked us to call" };

/** Tomorrow's appointments of the chosen types with where each one stands. */
export async function tomorrowConfirmations(now = new Date()) {
  const cfg = await confirmConfig();
  const tomorrow = addDay(todayAz(now), 1);
  const rows = await db.appointment.findMany({
    where: { type: { in: cfg.types.length ? cfg.types : ["sales"] }, status: { in: ["scheduled", "confirmed"] }, startAt: { gte: azAt(tomorrow, "00:00"), lt: azAt(addDay(tomorrow, 1), "00:00") }, customer: { isTest: false } },
    orderBy: { startAt: "asc" }, select: { id: true, type: true, status: true, unconfirmedIssued: true, startAt: true, customer: { select: { id: true, displayName: true } },
      confirmation: { select: { startAt: true, firstSentAt: true, resentAt: true, response: true, respondedAt: true } } } });
  // Also the ones that moved away from tomorrow from the link, so the office sees them.
  const movedAway = await db.appointmentConfirmation.findMany({ where: { startAt: { gte: azAt(tomorrow, "00:00"), lt: azAt(addDay(tomorrow, 1), "00:00") }, response: { in: ["rescheduled", "requested", "call_me"] },
    appointmentId: { notIn: rows.map((r) => r.id) } }, select: { startAt: true, response: true, newStartAt: true, appointment: { select: { id: true, customer: { select: { id: true, displayName: true } } } } } });
  return { date: tomorrow, cfg, rows, movedAway };
}
