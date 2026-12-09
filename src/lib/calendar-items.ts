/**
 * Calendar events (meetings, training, ride-alongs) and time off (David, 2026-12-02). The Calendar's + button books
 * these alongside sales appointments and tasks, and all of them show on the calendar and open when tapped.
 * Arizona is always UTC-7 (no daylight saving).
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { addDays, azMidnight, ymd } from "./day-map";
import { can, type PermissionMap } from "./permissions";
import { alertEventDeleted, alertEventSaved } from "./calendar-event-alerts";

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00-07:00`);

type Session = { user: { id: string; role: { ownRecordsOnly: boolean } } };
type PermSession = Session & { perms: PermissionMap };

/** Managers can change any event; anyone else only the ones they made. */
export const canEditEvent = (s: PermSession, createdById: string) =>
  createdById === s.user.id || (!s.user.role.ownRecordsOnly && can(s.perms, "scheduling", "edit"));

/** Everyone can book their own time off; managers can book it for anyone. */
export const canBookTimeOffFor = (s: PermSession, userId: string) =>
  userId === s.user.id || (!s.user.role.ownRecordsOnly && can(s.perms, "scheduling", "edit"));

/** Start and end from the form: all day (from day 1 through the last day) or a time on one day. */
export function whenFrom(p: { day: string; endDay?: string; allDay: boolean; start?: string; end?: string }) {
  if (!YMD.test(p.day)) throw new Error("Pick a date.");
  if (p.allDay) {
    const last = p.endDay && YMD.test(p.endDay) ? p.endDay : p.day;
    if (last < p.day) throw new Error("The last day can't be before the first day.");
    return { startAt: azMidnight(p.day), endAt: azMidnight(addDays(last, 1)) };
  }
  if (!HHMM.test(p.start ?? "") || !HHMM.test(p.end ?? "")) throw new Error("Pick a start and end time.");
  const startAt = at(p.day, p.start!), endAt = at(p.day, p.end!);
  if (endAt <= startAt) throw new Error("The end time has to be after the start time.");
  return { startAt, endAt };
}

/** Back the other way, for the edit form. */
export function formWhen(x: { startAt: Date; endAt: Date; allDay: boolean }) {
  const hhmm = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: "America/Phoenix", hour: "2-digit", minute: "2-digit", hour12: false });
  return x.allDay
    ? { day: ymd(x.startAt), endDay: ymd(new Date(x.endAt.getTime() - 60_000)), start: "", end: "" }
    : { day: ymd(x.startAt), endDay: ymd(x.startAt), start: hhmm(x.startAt), end: hhmm(x.endAt) };
}

// ───────── Events ─────────

export type EventInput = { title: string; day: string; endDay?: string; allDay: boolean; start?: string; end?: string; location?: string; notes?: string; peopleIds: string[] };

export async function saveCalendarEvent(p: EventInput, userId: string, id?: string) {
  const title = p.title.trim();
  if (!title) throw new Error("Give the event a name.");
  const when = whenFrom(p);
  const people = [...new Set(p.peopleIds.filter(Boolean))].map((x) => ({ id: x }));
  const data = { title, ...when, allDay: p.allDay, location: p.location?.trim() || null, notes: p.notes?.trim() || null };
  const prev = id ? await db.calendarEvent.findUnique({ where: { id }, include: { people: { select: { id: true } } } }) : null;
  // Moving it to a new day or time sets up the evening-before reminder again.
  const moved = !!prev && (prev.startAt.getTime() !== when.startAt.getTime() || prev.endAt.getTime() !== when.endAt.getTime());
  const ev = id
    ? await db.calendarEvent.update({ where: { id }, data: { ...data, people: { set: people }, ...(moved ? { remindedAt: null } : {}) } })
    : await db.calendarEvent.create({ data: { ...data, createdById: userId, people: { connect: people } } });
  await audit(userId, "calendar_event", ev.id, id ? "update" : "create", { people: p.peopleIds, startAt: when.startAt.toISOString() });
  await alertEventSaved(ev, people.map((x) => x.id), userId, prev ? { ...prev, peopleIds: prev.people.map((x) => x.id) } : null);
  return ev;
}

export async function deleteCalendarEvent(id: string, userId: string) {
  const ev = await db.calendarEvent.findUnique({ where: { id }, include: { people: { select: { id: true } } } });
  await db.calendarEvent.delete({ where: { id } });
  if (ev) await alertEventDeleted(ev, ev.people.map((x) => x.id), userId);
  await audit(userId, "calendar_event", id, "delete");
}

/** Reps see events they're on and team-wide ones (no people picked); everyone else sees all of them. */
export const eventScope = (s: Session): Prisma.CalendarEventWhereInput =>
  s.user.role.ownRecordsOnly ? { OR: [{ people: { none: {} } }, { people: { some: { id: s.user.id } } }, { createdById: s.user.id }] } : {};

// ───────── Time off ─────────

export type TimeOffInput = { userId: string; day: string; endDay?: string; allDay: boolean; start?: string; end?: string; reason?: string };

export async function saveTimeOff(p: TimeOffInput, byId: string, id?: string) {
  if (!p.userId) throw new Error("Pick who is off.");
  const when = whenFrom(p);
  const data = { userId: p.userId, ...when, allDay: p.allDay, reason: p.reason?.trim() || null };
  const t = id ? await db.timeOff.update({ where: { id }, data }) : await db.timeOff.create({ data: { ...data, createdById: byId } });
  await audit(byId, "time_off", t.id, id ? "update" : "create", { userId: p.userId, startAt: when.startAt.toISOString(), endAt: when.endAt.toISOString() });
  return t;
}

export async function deleteTimeOff(id: string, userId: string) {
  await db.timeOff.delete({ where: { id } });
  await audit(userId, "time_off", id, "delete");
}

export const timeOffScope = (s: Session): Prisma.TimeOffWhereInput => (s.user.role.ownRecordsOnly ? { userId: s.user.id } : {});

/** Time off for this person overlapping the window, if any. Used to stop assigning appointments to someone who is off. */
export const timeOffDuring = (userId: string, startAt: Date, endAt: Date) =>
  db.timeOff.findFirst({ where: { userId, startAt: { lt: endAt }, endAt: { gt: startAt } }, select: { id: true, reason: true } });

/** "Fri, Dec 5" or "Dec 5 – Dec 8" or "Fri, Dec 5 · 1:00 PM – 3:00 PM". */
export function whenLabel(x: { startAt: Date; endAt: Date; allDay: boolean }) {
  const o: Intl.DateTimeFormatOptions = { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric" };
  const t = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" });
  if (!x.allDay) return `${x.startAt.toLocaleDateString("en-US", o)} · ${t(x.startAt)} – ${t(x.endAt)}`;
  const first = ymd(x.startAt), last = ymd(new Date(x.endAt.getTime() - 60_000));
  return first === last ? `${x.startAt.toLocaleDateString("en-US", o)} · All day` : `${azMidnight(first).toLocaleDateString("en-US", o)} – ${azMidnight(last).toLocaleDateString("en-US", o)} · All day`;
}

/** Events and time off overlapping the days from `from` for `count` days. */
export async function calendarItems(s: Session, from: string, count: number) {
  const start = azMidnight(from), end = azMidnight(addDays(from, count));
  const [events, timeOff] = await Promise.all([
    db.calendarEvent.findMany({ where: { AND: [eventScope(s)], startAt: { lt: end }, endAt: { gt: start } }, orderBy: { startAt: "asc" }, take: 500,
      include: { people: { select: { id: true, name: true } } } }),
    db.timeOff.findMany({ where: { ...timeOffScope(s), startAt: { lt: end }, endAt: { gt: start } }, orderBy: { startAt: "asc" }, take: 500,
      include: { user: { select: { id: true, name: true } } } }),
  ]);
  return { events, timeOff };
}
export type CalendarItems = Awaited<ReturnType<typeof calendarItems>>;

/** The Arizona days a multi-day item covers, within the shown range. */
export function daysCovered(x: { startAt: Date; endAt: Date }, from: string, count: number) {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const d = addDays(from, i);
    if (x.startAt < azMidnight(addDays(d, 1)) && x.endAt > azMidnight(d)) out.push(d);
  }
  return out;
}
