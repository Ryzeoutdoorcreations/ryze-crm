/**
 * Phone alerts for sales reps about their appointments (David 2026-12-04):
 *  1. As soon as a rep is assigned to an appointment (booked with them, assigned the night before, or moved to them),
 *     they get a 🔔 + phone notification with the time, customer and city. If an appointment they already have moves
 *     to a new time, they're told too.
 *  2. Every morning at 6:30 AM Arizona time, each rep (and anyone shadowing) gets one notification listing that day's
 *     appointments in order.
 *
 * Both go through notify() (bell inbox + App Store app push + web push), so nothing new is needed on the phones.
 * Settings › Automations › "Appointment alerts for reps" has the switches and the morning time (setting appointments.repAlerts).
 * The morning summary is checked every 15 minutes (netlify/functions/appointment-confirmations.mts) and goes once a day.
 */
import "server-only";
import { db } from "./db";
import { audit } from "./audit";
import { notify } from "./notifications";
import { addDay, azAt, todayAz, TZ } from "./events";
import { splitQualifyingNote } from "./qualify";

const KEY = "appointments.repAlerts";
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** No morning summary after this (e.g. the setting was turned on at lunch): it would arrive too late to help. */
const MORNING_CUTOFF = "11:00";

export type RepAlertConfig = {
  /** Alert the rep when they're assigned to an appointment */
  onAssign: boolean;
  /** Also alert them when an appointment of theirs moves to a new time */
  onMove: boolean;
  /** Morning summary of the day's appointments */
  morning: boolean;
  /** Arizona time for the morning summary */
  morningAt: string;
  /** "At X's? Tap to start" before each sales appointment (David 2026-12-20, src/lib/start-alerts.ts) */
  startAlert: boolean;
};

export const DEFAULT_REP_ALERTS: RepAlertConfig = { onAssign: true, onMove: true, morning: true, morningAt: "06:30", startAlert: true };

export function normalizeRepAlerts(v: Partial<RepAlertConfig> | null | undefined): RepAlertConfig {
  const c = { ...DEFAULT_REP_ALERTS, ...(v ?? {}) };
  return { onAssign: c.onAssign !== false, onMove: c.onMove !== false, morning: c.morning !== false, startAlert: c.startAlert !== false,
    morningAt: typeof c.morningAt === "string" && HHMM.test(c.morningAt) ? c.morningAt : DEFAULT_REP_ALERTS.morningAt };
}

export async function repAlertConfig() {
  return normalizeRepAlerts((await db.setting.findUnique({ where: { key: KEY } }))?.value as Partial<RepAlertConfig> | undefined);
}

export async function saveRepAlertConfig(c: Partial<RepAlertConfig>, userId: string) {
  const value = normalizeRepAlerts(c);
  await db.setting.upsert({ where: { key: KEY }, update: { value, updatedById: userId }, create: { key: KEY, value, updatedById: userId } });
  await audit(userId, "setting", KEY, "update", value);
  return value;
}

const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
/** "Sat, Dec 5": a date, not "tomorrow", because the alert stays in the 🔔 and may be read another day. */
const dayWords = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });
const TYPE_WORD: Record<string, string> = { sales: "Design appointment", measure: "Measure visit", install: "Install", service: "Service visit" };
const dayUrl = (d: Date) => `/calendar?day=${d.toLocaleDateString("en-CA", { timeZone: TZ })}&rep=mine&days=1`;

/**
 * Tells a rep they've been assigned an appointment (or that one of theirs moved). Skips the person who made the change
 * (a rep booking themselves doesn't need telling), past appointments, cancelled ones and test customers.
 * Never throws: an alert failing must not stop the booking.
 */
export async function alertRepAboutAppointment(appointmentId: string, repId: string | null | undefined, byUserId: string | null, why: "assigned" | "moved" = "assigned") {
  try {
    if (!repId || repId === byUserId) return;
    const cfg = await repAlertConfig();
    if (why === "assigned" ? !cfg.onAssign : !cfg.onMove) return;
    const a = await db.appointment.findUnique({ where: { id: appointmentId },
      select: { id: true, type: true, status: true, unconfirmedIssued: true, startAt: true, notes: true, customer: { select: { displayName: true, billingCity: true, isTest: true } } } });
    if (!a || a.customer.isTest || !["scheduled", "confirmed"].includes(a.status) || a.startAt.getTime() < Date.now()) return;
    const rep = await db.user.findUnique({ where: { id: repId }, select: { active: true, deletedAt: true } });
    if (!rep?.active || rep.deletedAt) return;
    const where = [a.customer.displayName, a.customer.billingCity].filter(Boolean).join(" · ");
    const kind = TYPE_WORD[a.type] ?? "Appointment";
    await notify([repId], "appointment", {
      title: why === "assigned" ? `📅 New ${kind.toLowerCase()}: ${dayWords(a.startAt)}, ${time(a.startAt)}` : `🔁 Appointment moved: ${dayWords(a.startAt)}, ${time(a.startAt)}`,
      body: (why === "assigned" ? `You're assigned to ${where}.` : `${where} is now ${dayWords(a.startAt)} at ${time(a.startAt)}.`)
        + (a.status === "confirmed" && a.unconfirmedIssued ? " ⚠ The customer didn't confirm, so call ahead." : "")
        + (splitQualifyingNote(a.notes).qualifying ? `\nQualifying: ${splitQualifyingNote(a.notes).qualifying}` : ""),
      url: dayUrl(a.startAt), tag: `appt-${a.id}`,
    }, { alert: "appt_assigned" });
  } catch (e) { console.error("rep appointment alert failed", e); }
}

/** Each person with appointments on the day (assigned or shadowing), with them in time order. */
export async function dayAgendas(day: string) {
  const appts = await db.appointment.findMany({
    where: { status: { in: ["scheduled", "confirmed"] }, customer: { isTest: false }, startAt: { gte: azAt(day, "00:00"), lt: azAt(addDay(day, 1), "00:00") },
      OR: [{ assignedToId: { not: null } }, { shadows: { some: {} } }] },
    orderBy: { startAt: "asc" },
    select: { id: true, type: true, status: true, unconfirmedIssued: true, startAt: true, assignedToId: true, shadows: { select: { id: true } }, customer: { select: { displayName: true, billingCity: true } } } });
  const byUser = new Map<string, typeof appts>();
  for (const a of appts) for (const uid of [a.assignedToId, ...a.shadows.map((s) => s.id)]) {
    if (!uid) continue;
    byUser.set(uid, [...(byUser.get(uid) ?? []), a]);
  }
  return byUser;
}

export function morningMessage(day: string, list: { startAt: Date; type: string; status?: string; unconfirmedIssued?: boolean; customer: { displayName: string; billingCity: string | null } }[]) {
  const n = list.length;
  const lines = list.map((a) => `${time(a.startAt)} ${a.customer.displayName}${a.customer.billingCity ? ` (${a.customer.billingCity})` : ""}${a.type !== "sales" ? `, ${(TYPE_WORD[a.type] ?? a.type).toLowerCase()}` : ""}${a.status === "confirmed" && a.unconfirmedIssued ? " ⚠ unconfirmed, call ahead" : ""}`);
  return { title: `☀️ Good morning! You have ${n} appointment${n === 1 ? "" : "s"} today`, body: lines.join("\n"), url: dayUrl(azAt(day, "12:00")), tag: `day-${day}` };
}

/**
 * Sends the morning summary once a day, from the set time until 11 AM. The day is claimed first (a Setting row named
 * for the date), so two runs at once can't both send. Returns how many people were notified.
 */
export async function sweepMorningAlerts(now = new Date(), opts: { force?: boolean } = {}) {
  const cfg = await repAlertConfig();
  if (!cfg.morning && !opts.force) return 0;
  const day = todayAz(now);
  const hhmm = now.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
  if (!opts.force && (hhmm < cfg.morningAt || hhmm >= MORNING_CUTOFF)) return 0;
  if (!opts.force) {
    const claimed = await db.setting.create({ data: { key: `${KEY}.sent:${day}`, value: { at: now.toISOString() } } }).then(() => true, () => false);
    if (!claimed) return 0;
    // Tidy up the old claim rows now and then.
    await db.setting.deleteMany({ where: { key: { startsWith: `${KEY}.sent:`, lt: `${KEY}.sent:${addDay(day, -14)}` } } }).catch(() => {});
  }
  const agendas = await dayAgendas(day);
  if (!agendas.size) return 0;
  const people = await db.user.findMany({ where: { id: { in: [...agendas.keys()] }, active: true, deletedAt: null }, select: { id: true } });
  for (const p of people) await notify([p.id], "appointment", morningMessage(day, agendas.get(p.id)!), { alert: "appt_morning" }).catch((e) => console.error("morning alert failed", e));
  return people.length;
}

/** Settings › Automations "Send me a test": today's summary for just the person tapping it, so they can see it on their phone. */
export async function sendTestMorningAlert(userId: string, now = new Date()) {
  const day = todayAz(now);
  const mine = (await dayAgendas(day)).get(userId) ?? [];
  const msg = mine.length ? morningMessage(day, mine)
    : { title: "☀️ Good morning! No appointments on your calendar today", body: "This is a test of the 6:30 AM summary. Reps with appointments get the list here.", url: `/calendar?day=${day}&rep=mine&days=1`, tag: `day-${day}` };
  await notify([userId], "appointment", msg);
  return mine.length;
}
