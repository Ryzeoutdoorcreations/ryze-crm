/**
 * Online booking (David, 2026-12-01): customers book their own design appointment from Ryze's website and
 * Google Business Profile at /book. It works like a setter booking a lead: the customer and deal are made (or
 * matched), the appointment is booked with no rep (reps are assigned the night before), the lead source is set
 * (Website / Google Business Profile), and the usual "appointment booked" text and email go out.
 *
 * Only open times are shown: each time on the list takes up to `perSlot` appointments at once (0 = one per active
 * sales rep). Settings > Online booking sets the days, times, notice, how far ahead, closed days and services.
 */
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { audit } from "./audit";
import { notify } from "./notifications";
import { bookAppointment, createLead } from "./leads";

const TZ = "America/Phoenix"; // Arizona: no daylight saving time, always -07:00
const KEY = "booking.online";

export type BookingConfig = {
  enabled: boolean;
  days: number[]; // 0 = Sunday … 6 = Saturday
  times: string[]; // "HH:MM", 24-hour, Arizona time
  perSlot: number; // appointments allowed at the same time; 0 = one per active sales rep
  minNoticeHours: number;
  daysAhead: number;
  minutes: number;
  closedDates: string[]; // YYYY-MM-DD
  services: string[]; // "What are you interested in?" choices
};

export const DEFAULT_BOOKING: BookingConfig = {
  enabled: true,
  days: [1, 2, 3, 4, 5, 6],
  times: ["09:00", "12:00", "15:00", "17:30"],
  perSlot: 0,
  minNoticeHours: 18,
  daysAhead: 21,
  minutes: 90,
  closedDates: [],
  services: ["Artificial turf", "Pavers", "Putting green", "Pergola or patio cover", "Outdoor kitchen", "Fire pit or fire feature", "Outdoor lighting", "Landscaping, trees and plants", "Not sure yet"],
};

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const num = (v: unknown, d: number, lo: number, hi: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };

export function normalizeBooking(v: Partial<BookingConfig> | null | undefined): BookingConfig {
  const d = DEFAULT_BOOKING;
  const list = (x: unknown) => (Array.isArray(x) ? x.map(String).map((s) => s.trim()).filter(Boolean) : null);
  return {
    enabled: typeof v?.enabled === "boolean" ? v.enabled : d.enabled,
    days: Array.isArray(v?.days) ? [...new Set(v.days.map(Number).filter((n) => n >= 0 && n <= 6))].sort() : d.days,
    times: list(v?.times) ? [...new Set(list(v?.times)!.filter((t) => HHMM.test(t)))].sort() : d.times,
    perSlot: num(v?.perSlot, d.perSlot, 0, 50),
    minNoticeHours: num(v?.minNoticeHours, d.minNoticeHours, 0, 24 * 14),
    daysAhead: num(v?.daysAhead, d.daysAhead, 1, 90),
    minutes: num(v?.minutes, d.minutes, 15, 480),
    closedDates: list(v?.closedDates)?.filter((s) => YMD.test(s)) ?? d.closedDates,
    services: list(v?.services)?.map((s) => s.slice(0, 80)).slice(0, 30) ?? d.services,
  };
}

export async function bookingConfig(): Promise<BookingConfig> {
  return normalizeBooking((await db.setting.findUnique({ where: { key: KEY } }))?.value as Partial<BookingConfig> | undefined);
}

export async function saveBookingConfig(c: BookingConfig, userId: string) {
  const value = normalizeBooking(c);
  await db.setting.upsert({ where: { key: KEY }, update: { value, updatedById: userId }, create: { key: KEY, value, updatedById: userId } });
  await audit(userId, "setting", KEY, "update", value);
  return value;
}

/** Appointments allowed at the same time: the setting, or one per active sales rep (at least 1). */
export async function slotCapacity(c: BookingConfig) {
  if (c.perSlot > 0) return c.perSlot;
  const reps = await db.user.count({ where: { active: true, deletedAt: null, role: { key: "sales_rep" } } });
  return Math.max(1, reps);
}

export const azDate = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });
const azDow = (ymd: string) => new Date(`${ymd}T12:00:00-07:00`).getUTCDay();
const addDays = (ymd: string, n: number) => azDate(new Date(new Date(`${ymd}T12:00:00-07:00`).getTime() + n * 86_400_000));
export const slotStart = (ymd: string, hhmm: string) => new Date(`${ymd}T${hhmm}:00-07:00`);

export type OpenDay = { date: string; slots: { time: string; iso: string }[] };

/** Open times from today through daysAhead, grouped by day. Days with nothing open are left out. */
export async function openSlots(c?: BookingConfig, now = new Date()): Promise<OpenDay[]> {
  const cfg = c ?? (await bookingConfig());
  if (!cfg.enabled || !cfg.times.length || !cfg.days.length) return [];
  const capacity = await slotCapacity(cfg);
  const earliest = new Date(now.getTime() + cfg.minNoticeHours * 3_600_000);
  const today = azDate(now);
  const last = slotStart(addDays(today, cfg.daysAhead), "23:59");
  const booked = await db.appointment.findMany({ where: { type: "sales", status: { in: ["scheduled", "confirmed"] }, startAt: { lt: last }, endAt: { gt: now } },
    select: { startAt: true, endAt: true } });
  const out: OpenDay[] = [];
  for (let i = 0; i <= cfg.daysAhead; i++) {
    const ymd = addDays(today, i);
    if (!cfg.days.includes(azDow(ymd)) || cfg.closedDates.includes(ymd)) continue;
    const slots = cfg.times.flatMap((t) => {
      const start = slotStart(ymd, t), end = new Date(start.getTime() + cfg.minutes * 60_000);
      if (start < earliest) return [];
      const taken = booked.filter((a) => a.startAt < end && a.endAt > start).length;
      return taken < capacity ? [{ time: t, iso: start.toISOString() }] : [];
    });
    if (slots.length) out.push({ date: ymd, slots });
  }
  return out;
}

// ───────── Spam protection ─────────
// The form carries a signed "ticket" with the time it was shown. A submission needs a valid ticket that is at least
// a few seconds old (bots post instantly) and under 2 hours old, an empty hidden "website" field (bots fill every
// box), and the same phone or network can only book a few times a day.

const sign = (s: string) => createHmac("sha256", process.env.AUTH_SECRET ?? "ryze-dev").update(`ryze-book:${s}`).digest("base64url").slice(0, 32);
export const formTicket = (now = Date.now()) => `${now}.${sign(String(now))}`;

export function ticketAge(ticket: string, now = Date.now()): number | null {
  const [ts, sig] = ticket.split(".");
  if (!ts || !sig || !/^\d+$/.test(ts)) return null;
  const want = Buffer.from(sign(ts)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return (now - Number(ts)) / 1000;
}

export const MIN_FILL_SECONDS = 4;
const MAX_TICKET_SECONDS = 2 * 3600;
export const ticketValid = (ticket: string) => { const age = ticketAge(ticket); return age !== null && age >= 0 && age <= MAX_TICKET_SECONDS; };

const PER_PHONE_PER_DAY = 2, PER_IP_PER_DAY = 5, ALL_PER_HOUR = 30;

async function tooMany(phone: string, ip: string | null) {
  const day = new Date(Date.now() - 86_400_000), hour = new Date(Date.now() - 3_600_000);
  const base = { entity: "online_booking", action: "attempt" } as const;
  const [byPhone, byIp, all] = await Promise.all([
    db.auditLog.count({ where: { ...base, entityId: phone, createdAt: { gt: day } } }),
    ip ? db.auditLog.count({ where: { ...base, createdAt: { gt: day }, changes: { path: ["ip"], equals: ip } } }) : 0,
    db.auditLog.count({ where: { ...base, createdAt: { gt: hour } } }),
  ]);
  return byPhone >= PER_PHONE_PER_DAY || byIp >= PER_IP_PER_DAY || all >= ALL_PER_HOUR;
}

// ───────── Booking ─────────

export const SOURCES: Record<string, string> = { website: "Website", web: "Website", google: "Google Business Profile", gbp: "Google Business Profile",
  facebook: "Meta", instagram: "Meta", meta: "Meta" };
export const sourceName = (src?: string | null) => SOURCES[(src ?? "").toLowerCase()] ?? "Website";

export type BookingInput = {
  firstName: string; lastName: string; phone: string; email: string;
  street: string; city: string; zip: string; services: string[]; notes: string;
  startIso: string; src: string; ticket: string; trap: string; ip: string | null;
};
export type BookingResult = { ok: true; when: string; existing?: boolean } | { ok: false; error: string; slotGone?: boolean };

export const whenText = (d: Date) => d.toLocaleString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
const GENERIC = "Something went wrong. Please call us and we'll get you booked.";

export async function bookOnline(p: BookingInput): Promise<BookingResult> {
  const cfg = await bookingConfig();
  if (!cfg.enabled) return { ok: false, error: "Online booking is closed right now. Please call us to book." };
  const age = ticketAge(p.ticket);
  // Bots: say "booked" so they don't retry, but save nothing.
  if (p.trap.trim() || age === null || age < MIN_FILL_SECONDS) return { ok: true, when: "" };
  if (age > MAX_TICKET_SECONDS) return { ok: false, error: "This page was open a long time, so the times may have changed. Please reload and pick a time again.", slotGone: true };

  const first = p.firstName.trim().slice(0, 60), last = p.lastName.trim().slice(0, 60);
  const phone = p.phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  const email = p.email.trim().toLowerCase().slice(0, 200);
  if (!first || !last) return { ok: false, error: "Please enter your first and last name." };
  if (phone.length !== 10) return { ok: false, error: "Please enter a 10-digit phone number." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "That email address doesn't look right." };
  if (!p.street.trim() || !p.city.trim()) return { ok: false, error: "Please enter the address of the home we'll visit." };
  if (p.zip.trim() && !/^\d{5}$/.test(p.zip.trim())) return { ok: false, error: "Please enter a 5-digit zip code." };

  // Only a time that is still on the open list can be booked (it may have filled while they typed).
  const open = await openSlots(cfg);
  const slot = open.flatMap((d) => d.slots).find((s) => s.iso === p.startIso);
  if (!slot) return { ok: false, error: "Sorry, that time was just taken. Please pick another time.", slotGone: true };

  if (await tooMany(phone, p.ip)) return { ok: false, error: "We already have a booking from you. Please call us if you need to change it." };
  await audit(null, "online_booking", phone, "attempt", { ip: p.ip, src: p.src });

  const source = sourceName(p.src);
  const services = p.services.filter((s) => cfg.services.includes(s));
  const notes = [services.length ? `Interested in: ${services.join(", ")}` : null, p.notes.trim().slice(0, 1000) || null].filter(Boolean).join("\n");
  try {
    const lead = await createLead({ firstName: first, lastName: last, phone, email: email || undefined, street: p.street.trim().slice(0, 200), city: p.city.trim().slice(0, 80),
      state: "AZ", zip: p.zip.trim(), source, campaign: "Online booking", notes: notes || undefined }, null);
    // Someone with a deal that already has an upcoming appointment: don't double-book them.
    const upcoming = await db.appointment.findFirst({ where: { opportunityId: lead.opportunity.id, status: { in: ["scheduled", "confirmed"] }, startAt: { gt: new Date() } }, orderBy: { startAt: "asc" } });
    if (upcoming) {
      await db.activity.create({ data: { type: "note", body: `Tried to book online for ${whenText(new Date(slot.iso))}, but already has an appointment on ${whenText(upcoming.startAt)}.`,
        customerId: lead.customer.id, opportunityId: lead.opportunity.id } });
      await alertOffice(lead.customer.displayName, upcoming.startAt, source, true);
      return { ok: true, when: whenText(upcoming.startAt), existing: true };
    }
    const appt = await bookAppointment({ opportunityId: lead.opportunity.id, repId: null, startAt: new Date(slot.iso), minutes: cfg.minutes,
      notes: [`Booked online (${source})`, notes].filter(Boolean).join("\n") }, null);
    await audit(null, "appointment", appt.id, "booked_online", { source, ip: p.ip });
    await alertOffice(lead.customer.displayName, appt.startAt, source, false);
    return { ok: true, when: whenText(appt.startAt) };
  } catch (e) {
    console.error("[online booking]", e);
    return { ok: false, error: GENERIC };
  }
}

/** Tells setters, office staff and managers (the people who assign reps) about an online booking. */
async function alertOffice(name: string, at: Date, source: string, existing: boolean) {
  const people = await db.user.findMany({ where: { active: true, deletedAt: null, role: { key: { in: ["setter", "office", "owner", "general_manager", "sales_manager"] } } }, select: { id: true } });
  await notify(people.map((u) => u.id), "lead", existing
    ? { title: `📅 ${name} tried to book online again`, body: `They already have an appointment ${whenText(at)}. Give them a call.`, url: `/calendar?day=${azDate(at)}`, tag: `book-${name}` }
    : { title: `📅 New online booking (${source})`, body: `${name}, ${whenText(at)}. Needs a rep.`, url: `/calendar?day=${azDate(at)}`, tag: `book-${name}` })
    .catch((e) => console.error("booking alert failed", e));
}
