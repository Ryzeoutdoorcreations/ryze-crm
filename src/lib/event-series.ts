/** Saving, changing and deleting events that were added together (one Event per date, sharing a seriesId). */
import "server-only";
import { randomUUID } from "node:crypto";
import type { Event, Prisma } from "@prisma/client";
import { db } from "./db";
import { eventKey, todayAz } from "./events";
import { hideGoogleEvent, nameScore } from "./events-google";
import type { EventDates } from "./event-repeat";

type Contact = { name: string; role: string | null; phone: string | null; email: string | null; notes: string | null };
type NewEvent = Omit<Prisma.EventCreateManyInput, "startDay" | "endDay" | "cost" | "seriesId">;

/**
 * One event per date. Dates that already have this event (added earlier, or pulled in from the events Google calendar)
 * are left alone and returned as `skipped`, so a repeat never doubles them.
 */
export async function createEventSeries(data: NewEvent, dates: EventDates[], costOf: (made: number) => (number | null)[], contacts: Contact[]) {
  const first = dates[0].startDay, last = dates.reduce((a, d) => (d.endDay > a ? d.endDay : a), first);
  const there = (await db.event.findMany({ where: { status: { not: "cancelled" }, startDay: { lte: last }, endDay: { gte: first } }, select: { name: true, startDay: true, endDay: true } }))
    .filter((e) => (eventKey(e.name) && eventKey(e.name) === eventKey(data.name)) || nameScore(e.name, data.name) >= 0.9);
  const taken = (d: EventDates) => there.some((e) => e.startDay <= d.endDay && e.endDay >= d.startDay);
  const free = dates.filter((d) => !taken(d)), skipped = dates.filter(taken);
  if (!free.length) throw new Error(`${data.name} is already on the calendar for ${dates.length === 1 ? "that date" : `all ${dates.length} of those dates`}.`);
  const costs = costOf(free.length), seriesId = free.length > 1 ? randomUUID() : null;
  const made = await db.$transaction(async (tx) => {
    const rows = await tx.event.createManyAndReturn({ data: free.map((d, i) => ({ ...data, ...d, cost: costs[i], seriesId })), select: { id: true, startDay: true } });
    if (contacts.length) await tx.eventContact.createMany({ data: rows.flatMap((r) => contacts.map((c, i) => ({ ...c, eventId: r.id, order: i }))) });
    return rows;
  });
  return { made: made.sort((a, b) => a.startDay.localeCompare(b.startDay)), skipped };
}

/** The dates after this one in its series that aren't over yet. Past dates have hours and pay on them, so they never change. */
export async function laterInSeries(ev: Pick<Event, "id" | "seriesId" | "startDay">) {
  if (!ev.seriesId) return [];
  return db.event.findMany({ where: { seriesId: ev.seriesId, id: { not: ev.id }, startDay: { gt: ev.startDay }, endDay: { gte: todayAz() } }, orderBy: { startDay: "asc" } });
}

const CARRY = ["name", "opensAt", "closesAt", "status", "venue", "street", "city", "state", "zip", "radiusFeet", "cost", "notes"] as const;

/** Carry what just changed on one date over to the later ones. Each keeps its own date and anything that wasn't changed. */
export async function carryToLater(before: Event, after: Event) {
  const val = (v: unknown) => (v == null ? null : String(v));
  const data: Record<string, unknown> = {};
  for (const k of CARRY) if (val(before[k]) !== val(after[k])) data[k] = after[k];
  if (["venue", "street", "city", "zip"].some((k) => k in data)) {
    for (const k of ["venue", "street", "city", "state", "zip", "latitude", "longitude", "locationSource"] as const) data[k] = after[k];
  }
  const later = await laterInSeries(before);
  if (!later.length || !Object.keys(data).length) return [];
  await db.event.updateMany({ where: { id: { in: later.map((e) => e.id) } }, data: data as Prisma.EventUpdateManyMutationInput });
  return later.map((e) => ({ before: e, after: { ...e, ...data } as Event }));
}

/** Delete dates, except any people clocked in at (their hours would lose the event). Returns what went and who was on each. */
export async function deleteEvents(ids: string[]) {
  const evs = await db.event.findMany({ where: { id: { in: ids } }, orderBy: { startDay: "asc" }, include: { shifts: { select: { userId: true } }, _count: { select: { timeEntries: true } } } });
  const gone = evs.filter((e) => !e._count.timeEntries), goneIds = gone.map((e) => e.id);
  await db.$transaction([
    db.opportunity.updateMany({ where: { eventId: { in: goneIds } }, data: { eventId: null } }),
    db.event.deleteMany({ where: { id: { in: goneIds } } }),
  ]);
  // Came from the events Google calendar: don't let the next sync bring them back. One at a time: they share one setting.
  for (const e of gone) if (e.googleEventId) await hideGoogleEvent(e.googleEventId);
  return { gone, kept: evs.length - gone.length };
}
