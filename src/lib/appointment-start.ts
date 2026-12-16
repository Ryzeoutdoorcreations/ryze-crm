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
export const mapLink = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;

/**
 * Saves the start. Only the assigned rep can start their own appointment, only once, and only on its day.
 * `at` is when they tapped (the phone's time if it was saved with no signal; otherwise the server's time).
 */
export async function startAppointment(appointmentId: string, userId: string, at: Date, offline: boolean, pos?: { lat: number; lng: number } | null) {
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
    data: { startedAt: at, startedOffline: offline, startedLat: where?.lat ?? null, startedLng: where?.lng ?? null } });
  if (!r.count) return { startedAt: (await db.appointment.findUnique({ where: { id: a.id }, select: { startedAt: true } }))?.startedAt ?? at, already: true };
  await audit(userId, "appointment", a.id, "start", { startedAt: at.toISOString(), late: minutesLate(a.startAt, at), offline, located: !!where });
  return { startedAt: at, already: false };
}

export class StartError extends Error {}
