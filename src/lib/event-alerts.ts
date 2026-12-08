/**
 * Phone alerts for the events team (David, 2026-12-08: "Yes all of that please"):
 *  1. Put on an event's team → 🔔 + phone notification right away (and told if they're taken off).
 *  2. An event they're on changes date, hours or address, is cancelled, or comes back → told right away. This includes
 *     changes that come in from the events Google calendar.
 *  3. The evening before (from 6 PM Arizona), a reminder with tomorrow's hours and address; for a multi-day show, the
 *     evening before each day. Rides along with the 15-minute automations run.
 * Nobody is told about their own change. Goes through notify() (bell + App Store app push + web push).
 * Never throws: an alert failing must not stop the event saving.
 */
import "server-only";
import { db } from "./db";
import { notify } from "./notifications";
import { TZ, addDay, eventDays, hhmmLabel, todayAz } from "./events";

/** Reminders for tomorrow go out from this Arizona time (until midnight). */
export const EVENING_REMINDER_AT = "18:00";

type Ev = { id: string; name: string; status: string; startDay: string; endDay: string; opensAt: string; closesAt: string;
  venue?: string | null; street?: string | null; city?: string | null; zip?: string | null };
const where = (e: Ev) => [e.venue, e.street, e.city].map((x) => x?.trim()).filter(Boolean).join(", ");
const hours = (e: Ev) => `${hhmmLabel(e.opensAt)}–${hhmmLabel(e.closesAt)}`;
const url = (id: string) => `/events/${id}`;

async function people(eventId: string, skip: string | null) {
  const shifts = await db.eventShift.findMany({ where: { eventId, user: { active: true, deletedAt: null } }, select: { userId: true } });
  return shifts.map((s) => s.userId).filter((id) => id !== skip);
}

/** Someone was added to (or taken off) an event's team. */
export async function alertEventTeam(eventId: string, added: string[], removed: string[], byUserId: string) {
  try {
    const ev = await db.event.findUnique({ where: { id: eventId } });
    if (!ev || ev.status === "cancelled" || ev.endDay < todayAz()) return;
    const by = (await db.user.findUnique({ where: { id: byUserId }, select: { name: true } }))?.name ?? "Your events manager";
    const active = async (ids: string[]) => (ids.length ? (await db.user.findMany({ where: { id: { in: ids }, active: true, deletedAt: null }, select: { id: true } })).map((u) => u.id) : []);
    const add = await active(added.filter((id) => id !== byUserId)), off = await active(removed.filter((id) => id !== byUserId));
    const place = where(ev);
    if (add.length) await notify(add, "event", { title: `🎪 You're working ${ev.name}`.slice(0, 120),
      body: `${by} scheduled you: ${eventDays(ev)}, ${hours(ev)}${place ? ` at ${place}` : ""}.`, url: url(ev.id), tag: `event-${ev.id}` });
    if (off.length) await notify(off, "event", { title: `🎪 Off ${ev.name}`.slice(0, 120),
      body: `${by} took you off ${ev.name} (${eventDays(ev)}). You're no longer scheduled there.`, url: "/events", tag: `event-${ev.id}` });
  } catch (e) { console.error("event team alert failed", e); }
}

/**
 * An event changed. `before` and `after` are the event as it was and is; by is who changed it (null = the Google calendar).
 * Pass after = null when it was deleted. Only upcoming events, and only date / hours / address / cancelled count.
 */
export async function alertEventChange(before: Ev, after: Ev | null, byUserId: string | null, ids?: string[]) {
  try {
    const today = todayAz();
    if (before.endDay < today && (!after || after.endDay < today)) return;
    const to = ids ?? await people(before.id, byUserId);
    const list = to.filter((id) => id !== byUserId);
    if (!list.length) return;
    const by = byUserId ? (await db.user.findUnique({ where: { id: byUserId }, select: { name: true } }))?.name ?? "Your events manager" : "The events calendar";
    const name = after?.name ?? before.name;
    if (!after || (after.status === "cancelled" && before.status !== "cancelled")) {
      await notify(list, "event", { title: `❌ Cancelled: ${name}`.slice(0, 120), body: `${by}: ${name} on ${eventDays(before)} is cancelled. You don't need to go.`,
        url: after ? url(after.id) : "/events", tag: `event-${before.id}` });
      return;
    }
    if (after.status === "cancelled") return;
    if (before.status === "cancelled") {
      await notify(list, "event", { title: `✅ Back on: ${name}`.slice(0, 120), body: `${by}: ${name} is happening after all. ${eventDays(after)}, ${hours(after)}${where(after) ? ` at ${where(after)}` : ""}.`,
        url: url(after.id), tag: `event-${after.id}` });
      return;
    }
    const changes: string[] = [];
    if (before.startDay !== after.startDay || before.endDay !== after.endDay) changes.push(`now ${eventDays(after)}`);
    if (before.opensAt !== after.opensAt || before.closesAt !== after.closesAt) changes.push(`hours ${hours(after)}`);
    if (where(before) !== where(after) && where(after)) changes.push(`at ${where(after)}`);
    if (!changes.length) return;
    await notify(list, "event", { title: `🔁 Changed: ${name}`.slice(0, 120), body: `${by} updated ${name}: ${changes.join(", ")}.`, url: url(after.id), tag: `event-${after.id}` });
  } catch (e) { console.error("event change alert failed", e); }
}

/** Evening-before reminders. Each person is reminded once per event day (claimed before sending, so two runs can't both send). */
export async function sweepEventReminders(now = new Date()) {
  const clock = now.toLocaleTimeString("en-GB", { timeZone: TZ, hour12: false, hour: "2-digit", minute: "2-digit" });
  if (clock < EVENING_REMINDER_AT) return 0;
  const tomorrow = addDay(todayAz(now), 1);
  const shifts = await db.eventShift.findMany({
    where: { OR: [{ remindedFor: null }, { remindedFor: { not: tomorrow } }], user: { active: true, deletedAt: null },
      event: { status: { not: "cancelled" }, startDay: { lte: tomorrow }, endDay: { gte: tomorrow } } },
    select: { id: true, userId: true, event: true }, take: 500 });
  let sent = 0;
  for (const s of shifts) {
    const claimed = await db.eventShift.updateMany({ where: { id: s.id, OR: [{ remindedFor: null }, { remindedFor: { not: tomorrow } }] }, data: { remindedFor: tomorrow } });
    if (!claimed.count) continue;
    const ev = s.event, place = where(ev);
    await notify([s.userId], "event", { title: `🎪 Tomorrow: ${ev.name}`.slice(0, 120),
      body: `${hours(ev)}${place ? ` at ${place}` : ""}. Clock in from Events when you get there.`, url: url(ev.id), tag: `event-${ev.id}-${tomorrow}` });
    sent++;
  }
  return sent;
}
