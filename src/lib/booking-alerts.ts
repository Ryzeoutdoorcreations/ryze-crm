/**
 * "New appointment booked" alerts (David 2026-12-09: "create a notification for new leads booked. admins get the notification").
 * Whenever someone in RyzeOS books a sales appointment (Book New Lead, Event sign-up, the Lead pipeline, a customer's page),
 * the Owner and Admins get a 🔔 + phone notification with who, when, where, the source and who booked it.
 * Leads from the events team (booked at an event or by a brand ambassador) also go to the Events Manager, plus anyone picked
 * by name (Ron asked for Arash and himself to hear when an ambassador books).
 * Online bookings from the website already alert the office and managers (src/lib/booking.ts), so they're not sent twice.
 * The person who booked it is never told about their own booking; test customers are skipped.
 * Settings › Automations › "New booking alerts" (setting appointments.bookingAlerts). Never throws.
 */
import "server-only";
import { db } from "./db";
import { audit } from "./audit";
import { notify } from "./notifications";
import { TZ } from "./events";

const KEY = "appointments.bookingAlerts";

export type BookingAlertConfig = {
  /** Alert on every booking */
  on: boolean;
  /** Roles that hear about every booking */
  roles: string[];
  /** Also alert when the lead came from the events team */
  onEvent: boolean;
  /** Extra roles for events-team bookings */
  eventRoles: string[];
  /** Extra people (by user id) for events-team bookings */
  eventPeople: string[];
};

export const DEFAULT_BOOKING_ALERTS: BookingAlertConfig = { on: true, roles: ["owner", "general_manager"], onEvent: true, eventRoles: ["events_manager"], eventPeople: [] };

const strings = (v: unknown, fallback: string[]) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && !!x))].slice(0, 100) : fallback);
export function normalizeBookingAlerts(v: Partial<BookingAlertConfig> | null | undefined): BookingAlertConfig {
  const c = v ?? {};
  return { on: c.on !== false, roles: strings(c.roles, DEFAULT_BOOKING_ALERTS.roles), onEvent: c.onEvent !== false,
    eventRoles: strings(c.eventRoles, DEFAULT_BOOKING_ALERTS.eventRoles), eventPeople: strings(c.eventPeople, []) };
}
export async function bookingAlertConfig() {
  return normalizeBookingAlerts((await db.setting.findUnique({ where: { key: KEY } }))?.value as Partial<BookingAlertConfig> | undefined);
}
export async function saveBookingAlertConfig(c: Partial<BookingAlertConfig>, userId: string) {
  const value = normalizeBookingAlerts(c);
  await db.setting.upsert({ where: { key: KEY }, update: { value, updatedById: userId }, create: { key: KEY, value, updatedById: userId } });
  await audit(userId, "setting", KEY, "update", value);
  return value;
}

const when = (d: Date) => `${d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" })}, ${d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" })}`;

type Booking = { customer: string; city: string | null; startAt: Date; source: string | null; by: string; rep: string | null; event: string | null; ambassador: string | null };
export function bookingMessage(b: Booking, customerId: string) {
  const bits = [b.city, b.source && `Source: ${b.source}`, b.event && `Event: ${b.event}`, b.ambassador && b.ambassador !== b.by && `Ambassador: ${b.ambassador}`,
    b.rep ? `Rep: ${b.rep}` : "Rep: not assigned yet"].filter(Boolean);
  return { title: `📅 New appointment booked: ${b.customer}`.slice(0, 120),
    body: `${b.by} booked ${b.customer} for ${when(b.startAt)}. ${bits.join(" · ")}`.slice(0, 480), url: `/customers/${customerId}`, tag: `booked-${customerId}` };
}

/** After a staff member books a sales appointment. */
export async function alertAppointmentBooked(appointmentId: string, byUserId: string | null) {
  try {
    if (!byUserId) return; // online bookings already alert the office (src/lib/booking.ts)
    const cfg = await bookingAlertConfig();
    if (!cfg.on && !cfg.onEvent) return;
    const a = await db.appointment.findUnique({ where: { id: appointmentId }, select: { startAt: true, type: true, assignedTo: { select: { name: true } },
      customer: { select: { id: true, displayName: true, billingCity: true, isTest: true, leadSource: { select: { name: true } } } },
      opportunity: { select: { eventId: true, event: { select: { name: true } }, eventWorker: { select: { name: true } }, leadSource: { select: { name: true } } } } } });
    if (!a || a.type !== "sales" || a.customer.isTest) return;
    const by = await db.user.findUnique({ where: { id: byUserId }, select: { name: true, role: { select: { key: true } } } });
    const fromEvents = !!a.opportunity?.eventId || !!a.opportunity?.eventWorker || by?.role.key === "event_staff";
    const roles = [...(cfg.on ? cfg.roles : []), ...(fromEvents && cfg.onEvent ? cfg.eventRoles : [])];
    const people = await db.user.findMany({ where: { active: true, deletedAt: null, id: { not: byUserId },
      OR: [...(roles.length ? [{ role: { key: { in: roles } } }] : []), ...(fromEvents && cfg.onEvent && cfg.eventPeople.length ? [{ id: { in: cfg.eventPeople } }] : [])] }, select: { id: true } });
    await notify(people.map((p) => p.id), "lead", bookingMessage({ customer: a.customer.displayName, city: a.customer.billingCity, startAt: a.startAt,
      source: a.opportunity?.leadSource?.name ?? a.customer.leadSource?.name ?? null, by: by?.name ?? "Someone", rep: a.assignedTo?.name ?? null,
      event: a.opportunity?.event?.name ?? null, ambassador: a.opportunity?.eventWorker?.name ?? null }, a.customer.id), { alert: "booking_staff", actorId: byUserId });
  } catch (e) { console.error("booking alert failed", e); }
}

export async function sendTestBookingAlert(userId: string) {
  const m = bookingMessage({ customer: "Sample Customer", city: "Chandler", startAt: new Date(Date.now() + 2 * 86_400_000), source: "Events",
    by: "Sample Ambassador", rep: null, event: "Sample Home Show", ambassador: null }, "sample");
  await notify([userId], "lead", { ...m, body: `${m.body} (This is a test.)`, url: "/new-leads", tag: "booked-test" });
}
