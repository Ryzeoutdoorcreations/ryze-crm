/** Everything on one person's day for the home page: appointments, calendar events and meetings, crew visits, and to-dos. */
import "server-only";
import { db } from "./db";
import { can, type PermissionMap } from "./permissions";
import { myAppointments } from "./scope";
import { canStartNow } from "./appointment-start";
import { addDays, azMidnight, ymd } from "./az-days";

type Session = { user: { id: string; crewMember?: { id: string } | null }; perms: PermissionMap };
export type DayItem = {
  key: string; kind: "appointment" | "event" | "visit" | "task"; title: string; sub: string; href: string;
  startAt: Date; endAt: Date; timed: boolean; done: boolean; overdue?: boolean; practice?: boolean;
  phone?: string | null; address?: string | null; customerId?: string;
  /** Their own appointment: when they started it, and the Start link while they still can */
  startedAt?: Date | null; startHref?: string | null;
};

const TYPE: Record<string, string> = { sales: "Sales appointment", measure: "Measure visit", install: "Install", service: "Service visit" };
const place = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(", ");

export async function myDay(s: Session, now = new Date()): Promise<DayItem[]> {
  const me = s.user.id, today = ymd(now), from = azMidnight(today), to = azMidnight(addDays(today, 1));
  const crewId = s.user.crewMember?.id;
  const [appts, tasks, events, visits] = await Promise.all([
    can(s.perms, "scheduling") ? db.appointment.findMany({ where: { ...myAppointments(me), startAt: { gte: from, lt: to }, status: { not: "cancelled" } }, orderBy: { startAt: "asc" },
      include: { assignedTo: { select: { name: true } }, customer: { select: { id: true, displayName: true, phone: true, billingStreet1: true, billingCity: true, billingState: true, billingZip: true, isTest: true } },
        opportunity: { select: { property: { select: { street1: true, city: true, state: true, zip: true } } } } } }) : [],
    db.task.findMany({ where: { completedAt: null, dueAt: { lt: to }, OR: [{ assignees: { some: { userId: me } } }, { createdById: me, assignees: { none: {} } }] }, orderBy: { dueAt: "desc" }, take: 12,
      include: { customer: { select: { id: true, displayName: true } } } }),
    db.calendarEvent.findMany({ where: { startAt: { lt: to }, endAt: { gt: from }, OR: [{ people: { some: { id: me } } }, ...(can(s.perms, "scheduling") ? [{ people: { none: {} }, meeting: null }] : [])] }, orderBy: { startAt: "asc" }, take: 30,
      select: { id: true, title: true, startAt: true, endAt: true, allDay: true, location: true, meeting: { select: { id: true, status: true } } } }),
    crewId && can(s.perms, "projects") ? db.visit.findMany({ where: { assignments: { some: { crewMemberId: crewId } }, startAt: { lt: to }, OR: [{ endAt: { gt: from } }, { endAt: null, startAt: { gte: from } }] }, orderBy: { startAt: "asc" }, take: 30,
      select: { id: true, title: true, startAt: true, endAt: true, allDay: true, completedAt: true, job: { select: { number: true, customer: { select: { displayName: true } }, property: { select: { street1: true, city: true, state: true, zip: true } } } } } }) : [],
  ]);
  return [
    ...appts.map((a): DayItem => {
      const p = a.opportunity?.property, c = a.customer, mine = a.assignedToId === me;
      const [street, city, state, zip] = p?.street1 ? [p.street1, p.city, p.state, p.zip] : [c.billingStreet1, c.billingCity, c.billingState, c.billingZip];
      return { key: `a${a.id}`, kind: "appointment", title: c.displayName, sub: place(mine ? TYPE[a.type] ?? "Appointment" : `Shadowing ${a.assignedTo?.name ?? "(no rep yet)"}`, street, city),
        href: `/customers/${c.id}?appt=${a.id}`, startAt: a.startAt, endAt: a.endAt, timed: true, done: ["ran", "no_show"].includes(a.status), practice: c.isTest,
        phone: c.phone, address: street ? place(street, city, place(state) && `${state} ${zip ?? ""}`.trim()) : null, customerId: c.id,
        startedAt: mine ? a.startedAt : null, startHref: mine && canStartNow(a, now) ? `/start/${a.id}?from=home` : null };
    }),
    ...events.map((e): DayItem => ({ key: `e${e.id}`, kind: "event", title: e.title, sub: place(e.meeting ? "Video meeting" : "Event", e.location), href: e.meeting ? `/meetings/${e.meeting.id}` : `/schedule/item/event/${e.id}`,
      startAt: e.startAt, endAt: e.endAt, timed: !e.allDay, done: e.meeting?.status === "ended" })),
    ...visits.map((v): DayItem => ({ key: `v${v.id}`, kind: "visit", title: v.job?.customer.displayName ?? v.title ?? "Job", sub: place(v.job ? `Job #${v.job.number}` : null, v.job?.property?.street1, v.job?.property?.city), href: `/crew?visit=${v.id}`,
      startAt: v.startAt!, endAt: v.endAt ?? new Date(v.startAt!.getTime() + 3_600_000), timed: !v.allDay, done: !!v.completedAt,
      address: v.job?.property?.street1 ? place(v.job.property.street1, v.job.property.city, `${v.job.property.state ?? ""} ${v.job.property.zip ?? ""}`.trim()) : null })),
    // A to-do stays on the list until it's ticked off, so it never slips into "Earlier today".
    ...tasks.map((t): DayItem => ({ key: `t${t.id}`, kind: "task", title: t.title, sub: t.customer?.displayName ?? "To-do", href: t.customer ? `/customers/${t.customer.id}` : `/schedule/item/task/${t.id}`,
      startAt: t.dueAt, endAt: to, timed: t.hasTime && t.dueAt >= from, done: false, overdue: t.dueAt < from || (t.hasTime && t.dueAt < now) })),
  ];
}
