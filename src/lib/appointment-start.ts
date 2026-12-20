/**
 * "Start appointment" (David 2026-12-16: "when a rep gets to an appointment and starts it, it gives us the time they started
 * so that we can check if they were on time"). The assigned rep taps Start at the house; the time (and where the phone was)
 * is saved once and can't be changed by the rep. Managers see On time / N min late on the customer page and in
 * Reports > On time.
 */
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { miles } from "@/lib/geo";

const TZ = "America/Phoenix";
const azDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });

/** Up to this many minutes after the booked time still counts as on time. */
export const ON_TIME_GRACE_MIN = 5;

/** Minutes after the booked time they started (0 or less = early / right on time). */
export const minutesLate = (startAt: Date, startedAt: Date) => Math.round((startedAt.getTime() - startAt.getTime()) / 60_000);
export const isOnTime = (startAt: Date, startedAt: Date) => minutesLate(startAt, startedAt) <= ON_TIME_GRACE_MIN;

/** "On time", "2 min early" or "14 min late" / "1 hr 5 min late". */
export function lateWords(startAt: Date, startedAt: Date) {
  const m = minutesLate(startAt, startedAt);
  if (m > ON_TIME_GRACE_MIN) return `${dur(m)} late`;
  if (m < -1) return `On time (${dur(-m)} early)`;
  return "On time";
}
const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);

/** Pill colours: green on time, amber a little late, red 15+ minutes late. */
export function lateTone(startAt: Date, startedAt: Date) {
  const m = minutesLate(startAt, startedAt);
  return m <= ON_TIME_GRACE_MIN ? "bg-green-100 text-green-800" : m < 15 ? "bg-amber-100 text-amber-900" : "bg-red-100 text-red-800";
}

/** The Start button shows on the appointment's day (Arizona) while it's booked and not started yet. */
export function canStartNow(a: { status: string; startAt: Date; startedAt: Date | null }, now = new Date()) {
  return !a.startedAt && ["scheduled", "confirmed"].includes(a.status) && azDay(a.startAt) === azDay(now);
}

/** How far the phone was from the appointment's address when they started, in miles (null when either spot is unknown). */
export function milesFromHouse(a: { startedLat: number | null; startedLng: number | null }, home: { latitude: number | null; longitude: number | null } | null | undefined) {
  if (a.startedLat == null || a.startedLng == null || home?.latitude == null || home?.longitude == null) return null;
  return miles({ lat: a.startedLat, lng: a.startedLng }, { lat: home.latitude, lng: home.longitude });
}
/** Further than this from the house when they started = "Not at the house" flag (David 2026-12-20: about a quarter mile). */
export const NOT_AT_HOUSE_MI = 0.25;

/**
 * How a start was recorded (Appointment.startedVia). David 2026-12-20: reps were skipping Start and going straight into the
 * sale, so opening a site drawing, quote or design for today's appointment now starts it (the "skipped" ones), and the
 * "At X's? Tap to start" phone alert / home screen / calendar give them a quick way to tap it on arrival.
 */
export const START_VIA = ["button", "home", "calendar", "alert", "drawing", "quote", "design"] as const;
export type StartVia = (typeof START_VIA)[number];
export const startVia = (v: unknown): StartVia => (START_VIA as readonly unknown[]).includes(v) ? v as StartVia : "button";
export const VIA_WORDS: Record<StartVia, string> = {
  button: "Tapped Start", home: "Tapped Start (home screen)", calendar: "Tapped Start (calendar)", alert: "Tapped Start (phone alert)",
  drawing: "Started by opening the site drawing", quote: "Started by opening the quote", design: "Started by opening a design",
};
/** Short words for report tables. */
export const VIA_SHORT: Record<StartVia, string> = {
  button: "Start button", home: "Home screen", calendar: "Calendar", alert: "Phone alert", drawing: "Opened drawing", quote: "Opened quote", design: "Opened design",
};
/** Started by opening a tool instead of tapping Start. */
export const skippedStart = (via: string | null | undefined) => via === "drawing" || via === "quote" || via === "design";

/** Where-they-were flag: "no_location" (location off / blocked), "away" (more than a quarter mile from the house) or null. */
export function startFlag(a: { startedAt: Date | null; startedLat: number | null; startedLng: number | null }, home: { latitude: number | null; longitude: number | null } | null | undefined) {
  if (!a.startedAt) return null;
  if (a.startedLat == null || a.startedLng == null) return "no_location" as const;
  const mi = milesFromHouse(a, home);
  return mi != null && mi > NOT_AT_HOUSE_MI ? "away" as const : null;
}
export const FLAG_WORDS = { no_location: "No location", away: "Not at the house" } as const;

export const mapLink = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;

/**
 * Saves the start. Only the assigned rep can start their own appointment, only once, and only on its day.
 * `at` is when they tapped (the phone's time if it was saved with no signal; otherwise the server's time).
 */
export async function startAppointment(appointmentId: string, userId: string, at: Date, offline: boolean, pos?: { lat: number; lng: number } | null, via: StartVia = "button") {
  const a = await db.appointment.findUnique({ where: { id: appointmentId }, select: { id: true, status: true, startAt: true, startedAt: true, assignedToId: true } });
  if (!a) throw new StartError("That appointment was deleted.");
  if (a.assignedToId !== userId) throw new StartError("Only the rep on this appointment can start it.");
  if (a.startedAt) return { startedAt: a.startedAt, already: true };
  if (!["scheduled", "confirmed"].includes(a.status)) throw new StartError("This appointment isn't booked anymore.");
  if (azDay(a.startAt) !== azDay(at)) throw new StartError("You can only start an appointment on its day.");
  const ok = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
  const where = pos && ok(pos.lat) && ok(pos.lng) && Math.abs(pos.lat) <= 90 && Math.abs(pos.lng) <= 180 ? pos : null;
  // updateMany with startedAt: null so two taps (or a lost answer and a resend) can't overwrite the first time.
  const r = await db.appointment.updateMany({ where: { id: a.id, startedAt: null },
    data: { startedAt: at, startedOffline: offline, startedLat: where?.lat ?? null, startedLng: where?.lng ?? null, startedVia: via } });
  if (!r.count) return { startedAt: (await db.appointment.findUnique({ where: { id: a.id }, select: { startedAt: true } }))?.startedAt ?? at, already: true };
  await audit(userId, "appointment", a.id, "start", { startedAt: at.toISOString(), late: minutesLate(a.startAt, at), offline, located: !!where, via });
  return { startedAt: at, already: false };
}

export class StartError extends Error {}

/** Opening a drawing / quote / design this long before the booked time is prep, not the start (David 2026-12-20). */
export const PREP_BEFORE_MIN = 60;

/**
 * The appointment that opening a site drawing, quote or design would start: the person's own sales appointment with this
 * customer today, booked or confirmed, not started yet, and no more than an hour away (earlier than that is prep).
 * Shadowing reps, the office and managers are never stopped.
 */
export async function pendingStart(customerId: string | null | undefined, userId: string, now = new Date()) {
  if (!customerId) return null;
  const day = azDay(now);
  const list = await db.appointment.findMany({
    where: { customerId, assignedToId: userId, type: "sales", status: { in: ["scheduled", "confirmed"] }, startedAt: null,
      startAt: { gte: new Date(now.getTime() - 18 * 3600_000), lte: new Date(now.getTime() + PREP_BEFORE_MIN * 60_000) } },
    orderBy: { startAt: "asc" }, select: { id: true, startAt: true, customer: { select: { displayName: true } } } });
  const a = list.find((x) => azDay(x.startAt) === day);
  return a ? { id: a.id, startAt: a.startAt, customer: a.customer.displayName } : null;
}
