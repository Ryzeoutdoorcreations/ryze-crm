/**
 * Phone alerts for calendar events (meetings, training, ride-alongs) made with the Calendar's + button
 * (David 2026-12-09: "add an alert when an event, or task are added to their calendar"; tasks already had them).
 *  1. Put on an event (new event, or added to one later) → 🔔 + phone notification right away.
 *  2. An event they're on moves (day, time or place) or is deleted → told right away. Taken off an event → told.
 *  3. The evening before (from 6 PM Arizona), a reminder with tomorrow's time and place. Once per event; moving it sets it up again.
 * Only the people picked on the event are told (an event with nobody picked is for the whole team and alerts nobody).
 * Nobody is told about their own change. Goes through notify() (bell + App Store app push + web push).
 * Never throws: an alert failing must not stop the event saving.
 */
import "server-only";
import { db } from "./db";
import { notify } from "./notifications";
import { TZ, addDay, azAt, todayAz } from "./events";

/** Reminders for tomorrow's events go out from this Arizona time. */
export const EVENT_REMINDER_AT = "18:00";

type Ev = { id: string; title: string; startAt: Date; endAt: Date; allDay: boolean; location: string | null };

const dayWords = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const ymdAz = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });
/** "Thu, Dec 10, 9:00 AM–10:00 AM" or "Thu, Dec 10 (all day)" or "Thu, Dec 10 – Sat, Dec 12". */
export function eventWhen(e: Ev) {
  if (!e.allDay) return `${dayWords(e.startAt)}, ${time(e.startAt)}–${time(e.endAt)}`;
  const last = new Date(e.endAt.getTime() - 60_000);
  return ymdAz(last) === ymdAz(e.startAt) ? `${dayWords(e.startAt)} (all day)` : `${dayWords(e.startAt)} – ${dayWords(last)}`;
}
const at = (e: Ev) => (e.location ? ` at ${e.location}` : "");
const url = (id: string) => `/schedule/item/event/${id}`;

async function activeOnly(ids: string[], exceptId?: string) {
  const want = [...new Set(ids)].filter((id) => id && id !== exceptId);
  if (!want.length) return [];
  const people = await db.user.findMany({ where: { id: { in: want }, active: true, deletedAt: null }, select: { id: true } });
  return people.map((p) => p.id);
}
async function byName(userId: string) {
  return (await db.user.findUnique({ where: { id: userId }, select: { name: true } }))?.name ?? "Someone";
}

/**
 * After an event is saved. `before` is the event as it was (null for a new one).
 * New people get "added"; people already on it get "changed" if the day, time or place moved; people taken off get "removed".
 */
export async function alertEventSaved(ev: Ev, peopleIds: string[], byUserId: string, before: (Ev & { peopleIds: string[] }) | null) {
  try {
    const was = new Set(before?.peopleIds ?? []);
    const now = new Set(peopleIds);
    const added = await activeOnly(peopleIds.filter((id) => !was.has(id)), byUserId);
    const moved = !!before && (before.startAt.getTime() !== ev.startAt.getTime() || before.endAt.getTime() !== ev.endAt.getTime()
      || before.allDay !== ev.allDay || (before.location ?? "") !== (ev.location ?? ""));
    const stayed = moved ? await activeOnly(peopleIds.filter((id) => was.has(id)), byUserId) : [];
    const removed = before ? await activeOnly(before.peopleIds.filter((id) => !now.has(id)), byUserId) : [];
    if (!added.length && !stayed.length && !removed.length) return;
    const by = await byName(byUserId);
    const tag = `cal-event-${ev.id}`;
    await Promise.allSettled([
      added.length && notify(added, "event", { title: `📅 New event: ${ev.title}`.slice(0, 120),
        body: `${by} added you to ${ev.title}: ${eventWhen(ev)}${at(ev)}.`, url: url(ev.id), tag }, { alert: "calendar_event" }),
      stayed.length && notify(stayed, "event", { title: `🔁 Event changed: ${ev.title}`.slice(0, 120),
        body: `${by} changed ${ev.title}. Now ${eventWhen(ev)}${at(ev)}.`, url: url(ev.id), tag }, { alert: "calendar_event" }),
      removed.length && notify(removed, "event", { title: `➖ Taken off: ${ev.title}`.slice(0, 120),
        body: `${by} took you off ${ev.title} (${eventWhen(ev)}). You don't need to go.`, url: "/schedule", tag }, { alert: "calendar_event" }),
    ]);
  } catch (e) { console.error("calendar event alert failed", e); }
}

/** Before an event is deleted: tell the people on it that it's off. */
export async function alertEventDeleted(ev: Ev, peopleIds: string[], byUserId: string) {
  try {
    if (ev.endAt.getTime() < Date.now()) return; // already over, nothing to tell
    const ids = await activeOnly(peopleIds, byUserId);
    if (!ids.length) return;
    await notify(ids, "event", { title: `❌ Cancelled: ${ev.title}`.slice(0, 120),
      body: `${await byName(byUserId)} cancelled ${ev.title} (${eventWhen(ev)}).`, url: "/schedule", tag: `cal-event-${ev.id}` }, { alert: "calendar_event" });
  } catch (e) { console.error("calendar event alert failed", e); }
}

/** Evening-before reminders for tomorrow's events. Each event is claimed (remindedAt) before sending. Returns how many were sent. */
export async function sweepCalendarEventReminders(now = new Date()) {
  const clock = now.toLocaleTimeString("en-GB", { timeZone: TZ, hour12: false, hour: "2-digit", minute: "2-digit" });
  if (clock < EVENT_REMINDER_AT) return 0;
  const tomorrow = addDay(todayAz(now), 1);
  const events = await db.calendarEvent.findMany({
    where: { remindedAt: null, startAt: { gte: azAt(tomorrow, "00:00"), lt: azAt(addDay(tomorrow, 1), "00:00") }, people: { some: {} } },
    select: { id: true, title: true, startAt: true, endAt: true, allDay: true, location: true, people: { select: { id: true } } }, take: 300 });
  let sent = 0;
  for (const ev of events) {
    const claimed = await db.calendarEvent.updateMany({ where: { id: ev.id, remindedAt: null }, data: { remindedAt: now } });
    if (!claimed.count) continue;
    const ids = await activeOnly(ev.people.map((p) => p.id));
    if (!ids.length) continue;
    await notify(ids, "event", { title: `📅 Tomorrow: ${ev.title}`.slice(0, 120),
      body: `${eventWhen(ev)}${at(ev)}.`, url: url(ev.id), tag: `cal-event-${ev.id}-${tomorrow}` }, { alert: "calendar_event" })
      .catch((e) => console.error("calendar event reminder failed", e));
    sent++;
  }
  return sent;
}
