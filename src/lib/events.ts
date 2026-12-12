/**
 * Events team (David, 2026-11-30): events with their contacts, a separate events calendar, clocking in at the booth,
 * auto clock-out when a worker leaves (a geofence while the app is open, and at closing time as the backstop),
 * hours × hourly rate, and bonuses for appointments that ran and sold from leads the worker signed up.
 *
 * All days and times are Arizona time (UTC-7 all year, no daylight saving).
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { getSetting } from "./settings";
import { findPlace, placesReady } from "./places";
import { locate, miles } from "./geo";

export const TZ = "America/Phoenix";
export const todayAz = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: TZ });
/** "2026-12-05" + "17:00" → that moment in Arizona. */
export const azAt = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00-07:00`);
export const addDay = (day: string, n: number) => new Date(azAt(day, "12:00").getTime() + n * 86_400_000).toLocaleDateString("en-CA", { timeZone: TZ });
export const feetBetween = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.round(miles(a, b) * 5280);

export const EVENT_STATUS = {
  planned: { label: "Planned", dot: "blue" },
  confirmed: { label: "Confirmed", dot: "green" },
  done: { label: "Done", dot: "gray" },
  cancelled: { label: "Cancelled", dot: "red" },
} as const;
export type EventStatus = keyof typeof EVENT_STATUS;

export const OUT_REASON: Record<string, string> = {
  manual: "Clocked out", left_area: "Auto: left the event", event_closed: "Auto: event closed", manager: "Set by a manager",
};

export async function eventConfig() {
  const [ranBonus, soldBonus, payPeriod, graceMinutes, radiusFeet, mileageRate, deductMiles] = await Promise.all([
    getSetting("events.ranBonus"), getSetting("events.soldBonus"), getSetting("events.payPeriod"), getSetting("events.closeGraceMinutes"), getSetting("events.radiusFeet"),
    getSetting("events.mileageRate"), getSetting("events.mileageDeductMiles"),
  ]);
  return { ranBonus: Number(ranBonus) || 0, soldBonus: Number(soldBonus) || 0, payPeriod: payPeriod === "weekly" ? "weekly" as const : "biweekly" as const,
    graceMinutes: Math.max(0, Number(graceMinutes) || 0), radiusFeet: Math.max(100, Number(radiusFeet) || 1000),
    mileageRate: Math.max(0, Number(mileageRate) || 0), deductMiles: Math.max(0, Number(deductMiles) || 0) };
}

/** "Dec 5" or "Dec 5 – 7" (Arizona). */
export function eventDays(e: { startDay: string; endDay: string }) {
  const f = (d: string, o: Intl.DateTimeFormatOptions) => azAt(d, "12:00").toLocaleDateString("en-US", { timeZone: TZ, ...o });
  if (e.startDay === e.endDay) return f(e.startDay, { weekday: "short", month: "short", day: "numeric" });
  const sameMonth = e.startDay.slice(0, 7) === e.endDay.slice(0, 7);
  return `${f(e.startDay, { month: "short", day: "numeric" })} – ${f(e.endDay, sameMonth ? { day: "numeric" } : { month: "short", day: "numeric" })}`;
}
export const hhmmLabel = (hhmm: string) => azAt("2026-01-01", hhmm).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
/** Short time for tight spots like calendar tiles: "09:30" → "9:30a", "14:00" → "2p". */
export const hhmmShort = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h)) return hhmm;
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "a" : "p"}`;
};
export const timeLabel = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
export const hoursOf = (e: { clockInAt: Date; clockOutAt: Date | null }, now = new Date()) => Math.max(0, ((e.clockOutAt ?? now).getTime() - e.clockInAt.getTime()) / 3_600_000);
export const hoursLabel = (h: number) => `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, "0")}m`;

/**
 * Where the booth is, for clock-in and the auto clock-out fence.
 * Google first when there's a key (Places API (New)): it knows where venues and buildings really are. The free Census
 * lookup only places an address somewhere along its street's block range, which for a ballpark, park or mall can be
 * far from the booth (David 2026-12-09: reps at the event were told they were over a mile away). Census is the backup.
 */
export async function geocodeEvent(e: { venue?: string | null; street?: string | null; city?: string | null; state?: string | null; zip?: string | null }) {
  if (!e.street && !e.city && !e.zip) {
    // Only a venue name ("Mark Coronado Park", common on the events Google calendar): ask Google where it is.
    const g = e.venue ? await findPlace(`${e.venue}, Arizona`) : null;
    return g ? { latitude: g.lat, longitude: g.lng, locationSource: "google" } : { latitude: null, longitude: null, locationSource: null };
  }
  const address = [e.street, e.city, [e.state || "AZ", e.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const google = async () => (e.street ? await findPlace(address) : null) ?? (e.venue ? await findPlace(`${e.venue}, ${address}`) : null);
  if (placesReady()) {
    const g = await google();
    if (g) return { latitude: g.lat, longitude: g.lng, locationSource: "google" };
  }
  const spots = await locate([e], 1);
  const spot = [...spots.values()][0];
  if (spot && !spot.approx) return { latitude: spot.lat, longitude: spot.lng, locationSource: "census" };
  if (!spot) return { latitude: null, longitude: null, locationSource: null };
  return { latitude: spot.lat, longitude: spot.lng, locationSource: "approx" };
}
/** A geofence only counts when we know where the booth really is. */
export const hasFence = (e: { latitude: number | null; longitude: number | null; locationSource: string | null }) =>
  e.latitude != null && e.longitude != null && e.locationSource !== "approx";

/**
 * Upcoming events with an address nobody has looked up yet (added in bulk rather than through the form) get their
 * spot found here, from the hourly automations. A miss is marked "missed" so it isn't retried every hour.
 */
export async function locateNewEvents(limit = 25) {
  const events = await db.event.findMany({ where: { latitude: null, locationSource: null, endDay: { gte: todayAz() },
    OR: [{ street: { not: null } }, { city: { not: null } }, { zip: { not: null } }, { venue: { not: null } }] }, orderBy: { startDay: "asc" }, take: limit });
  let n = 0;
  for (const ev of events) {
    const geo = await geocodeEvent(ev).catch(() => null);
    await db.event.update({ where: { id: ev.id }, data: geo?.latitude != null ? geo : { locationSource: "missed" } });
    if (geo?.latitude != null) n++;
  }
  // Upcoming events placed by the Census lookup before Google came first: look them up on Google once.
  // "census_checked" = Google had nothing better, so the Census spot stays (still a fence) and isn't retried.
  if (placesReady()) {
    const old = await db.event.findMany({ where: { locationSource: "census", endDay: { gte: todayAz() } }, orderBy: { startDay: "asc" }, take: limit });
    for (const ev of old) {
      const geo = await geocodeEvent(ev).catch(() => null);
      if (!geo) continue;
      await db.event.update({ where: { id: ev.id }, data: geo.locationSource === "google" ? geo : { locationSource: "census_checked" } });
      if (geo.locationSource === "google") n++;
    }
  }
  return n;
}

/** Events someone can clock in to right now: running today, not cancelled. */
export function eventsToday(now = new Date()) {
  const day = todayAz(now);
  return db.event.findMany({ where: { startDay: { lte: day }, endDay: { gte: day }, status: { not: "cancelled" } }, orderBy: [{ opensAt: "asc" }, { name: "asc" }] });
}

export const openEntry = (userId: string) => db.timeEntry.findFirst({ where: { userId, clockOutAt: null }, orderBy: { clockInAt: "desc" }, include: { event: true } });

type Pos = { lat: number; lng: number; accuracy: number } | null;

const feetOrMiles = (ft: number) => ft >= 5280 ? `${(ft / 5280).toFixed(1)} miles` : `${ft.toLocaleString()} ft`;
/** Phones with Precise Location off (iPhone) only share a spot to within a few miles, fuzzed on purpose. */
export const ROUGH_FIX_FT = 1500;

/** Why a clock-in was refused, worded so the rep knows what to fix: their phone's location, or the event's map pin. */
export function clockInTooFar(distance: number, accuracyFt: number, event: { name: string; venue: string | null }) {
  const where = event.venue || event.name;
  if (accuracyFt > ROUGH_FIX_FT) {
    return `Your phone is only sharing a rough location (within about ${feetOrMiles(accuracyFt)}), so RyzeOS can't tell you're at ${where}. ` +
      "Turn on Precise Location: iPhone Settings → Privacy & Security → Location Services → RyzeOS (or Safari Websites) → Precise Location on. " +
      "Then step outside or away from the building for a moment and try again.";
  }
  return `RyzeOS has you about ${feetOrMiles(distance)} from ${where}'s map pin. If you're not there yet, clock in when you arrive. ` +
    "If you're already at the booth, the pin is in the wrong place: ask your events manager to open the event and tap \"Move the spot to where I am\".";
}

/**
 * Clock in at an event. Only at the booth (David, 2026-12-08: "block them from clocking in if they aren't at the event"):
 * the phone must share its location, the event must have an exact map spot, and they must be within its radius.
 */
export async function clockIn(userId: string, eventId: string, pos: Pos) {
  if (await db.timeEntry.findFirst({ where: { userId, clockOutAt: null } })) throw new Error("You're already clocked in.");
  const event = (await eventsToday()).find((e) => e.id === eventId);
  if (!event) throw new Error("That event isn't running today.");
  const now = new Date(), day = todayAz(now);
  if (now >= new Date(azAt(day, event.closesAt).getTime())) throw new Error(`${event.name} closed at ${hhmmLabel(event.closesAt)} today.`);
  if (!hasFence(event)) throw new Error(`${event.name} doesn't have its exact spot on the map yet, so clock-in is locked. Ask your events manager to fix the address, or to tap "Use my location here" on the event at the booth.`);
  if (!pos) throw new Error("RyzeOS needs your location to clock you in. Turn on Location for RyzeOS (iPhone: Settings → RyzeOS → Location → While Using; Android: tap the lock icon by ryzeos.net → Location → Allow), then try again at the booth.");
  const distance = feetBetween(pos, { lat: event.latitude!, lng: event.longitude! });
  const accuracyFt = Math.round(pos.accuracy * 3.28);
  if (distance - Math.min(accuracyFt, 1500) > event.radiusFeet) {
    await audit(userId, "event", eventId, "clock_in_blocked", { distance, accuracyFt, lat: pos.lat, lng: pos.lng, spot: event.locationSource });
    throw new Error(clockInTooFar(distance, accuracyFt, event));
  }
  const staff = await db.eventStaff.findUnique({ where: { userId }, omit: HOME_OMIT });
  const entry = await db.timeEntry.create({ data: { userId, eventId, clockInAt: now, hourlyRate: staff?.hourlyRate ?? 0,
    inLat: pos.lat, inLng: pos.lng, inDistanceFt: distance, lastSeenAt: now, lastSeenInsideAt: now } });
  await db.eventShift.upsert({ where: { eventId_userId: { eventId, userId } }, update: {}, create: { eventId, userId } });
  await audit(userId, "time_entry", entry.id, "clock_in", { eventId, distance });
  return entry;
}

export async function clockOut(entryId: string, by: string | null, reason: keyof typeof OUT_REASON, opts: { at?: Date; pos?: Pos; flag?: string | null; miles?: number | null } = {}) {
  const entry = await db.timeEntry.findUnique({ where: { id: entryId } });
  if (!entry || entry.clockOutAt) return entry;
  const at = new Date(Math.max(entry.clockInAt.getTime(), (opts.at ?? new Date()).getTime()));
  const flag = [entry.flag, opts.flag].filter(Boolean).join(" · ") || null;
  const done = await db.timeEntry.update({ where: { id: entryId }, data: { clockOutAt: at, outReason: reason, outLat: opts.pos?.lat ?? null, outLng: opts.pos?.lng ?? null, flag,
    ...(opts.miles != null ? { miles: opts.miles } : {}) } });
  await audit(by, "time_entry", entryId, "clock_out", { reason, at: at.toISOString() });
  return done;
}

/** After this long without hearing from the phone, we can't say when they left. */
const LOST_TRACK_MINUTES = 15;
/** How long the phone must keep reporting them away from the booth before the geofence clocks them out. */
const LEAVE_MINUTES = 5;

/**
 * The phone reports where it is while the app is open. Inside the geofence: remember it. Outside: clock them out.
 * If the app hadn't seen them for a while (phone locked or the app closed), we can't know exactly when they left,
 * so they're clocked out now (or at closing time, if that came first) and the entry is flagged for the manager.
 */
export async function ping(userId: string, entryId: string, pos: { lat: number; lng: number; accuracy: number }) {
  const entry = await db.timeEntry.findFirst({ where: { id: entryId, userId }, include: { event: true } });
  if (!entry || entry.clockOutAt) return { clockedOut: true as const, why: null };
  const now = new Date();
  const ev = entry.event;
  // Past closing + breakdown time (David 2026-12-10: 15 minutes): clocked out at that time, whether they're at the booth or not.
  if (ev) {
    const { graceMinutes } = await eventConfig();
    const done = new Date(azAt(todayAz(entry.clockInAt), ev.closesAt).getTime() + graceMinutes * 60_000);
    if (now >= done) {
      await clockOut(entryId, null, "event_closed", { at: done < entry.clockInAt ? entry.clockInAt : done, pos });
      return { clockedOut: true as const, why: `${ev.name} closed, and the ${graceMinutes} minutes to break down the booth are up, so you were clocked out at ${timeLabel(done)}.` };
    }
  }
  if (!ev || !hasFence(ev)) { await db.timeEntry.update({ where: { id: entryId }, data: { lastSeenAt: now } }); return { clockedOut: false as const, distance: null }; }
  // "Inside" = near the event's map pin, or near where they clocked in. Clock-in already checked they were at the booth,
  // so if the pin is a little off (a big park or ballpark), standing still where they clocked in never counts as leaving.
  const pin = feetBetween(pos, { lat: ev.latitude!, lng: ev.longitude! });
  const fromClockIn = entry.inLat != null && entry.inLng != null ? feetBetween(pos, { lat: entry.inLat, lng: entry.inLng }) : Infinity;
  const distance = Math.min(pin, fromClockIn);
  // Phone locations wobble, so a reading only counts as "gone" when even its error margin is outside the fence.
  const slack = Math.min(Math.max(pos.accuracy * 3.28, 150), 1500);
  const inside = distance <= ev.radiusFeet + slack;
  if (inside || pos.accuracy > 2000) {
    await db.timeEntry.update({ where: { id: entryId }, data: { lastSeenAt: now, ...(inside && pos.accuracy <= 2000 ? { lastSeenInsideAt: now } : {}) } });
    return { clockedOut: false as const, distance };
  }
  // One stray reading never clocks anyone out (David 2026-12-09: a brand ambassador was clocked out right after clocking
  // in without moving). They must have been away for LEAVE_MINUTES, i.e. several readings in a row, first.
  if (now.getTime() - (entry.lastSeenInsideAt ?? entry.clockInAt).getTime() < LEAVE_MINUTES * 60_000) {
    await db.timeEntry.update({ where: { id: entryId }, data: { lastSeenAt: now } });
    return { clockedOut: false as const, distance };
  }
  const lastInside = entry.lastSeenInsideAt ?? entry.clockInAt;
  // Paid no later than the end of breakdown time (closing + Settings › Events minutes).
  const close = new Date(azAt(todayAz(entry.clockInAt), ev.closesAt).getTime() + (await eventConfig()).graceMinutes * 60_000);
  const gapMin = (now.getTime() - lastInside.getTime()) / 60_000;
  // Paid until the last time they were seen at the booth (the wait above shouldn't add minutes), unless the app lost track.
  const left = gapMin <= LOST_TRACK_MINUTES ? lastInside : now;
  const at = left < close ? left : close;
  const flag = gapMin > LOST_TRACK_MINUTES
    ? `The app last saw them at the event at ${timeLabel(lastInside)} and next saw them away at ${timeLabel(now)}. Check when they really left.` : null;
  await clockOut(entryId, null, "left_area", { at, pos, flag });
  return { clockedOut: true as const, why: `You left ${ev.venue || ev.name}, so you were clocked out at ${timeLabel(at)}.` };
}

/** Anyone still on the clock 15 minutes (Settings › Events) after closing is clocked out then; that time is paid for breaking down the booth. */
export async function closeOverdueClocks(now = new Date()) {
  const { graceMinutes } = await eventConfig();
  const open = await db.timeEntry.findMany({ where: { clockOutAt: null }, include: { event: true } });
  let n = 0;
  for (const e of open) {
    const close = e.event ? azAt(todayAz(e.clockInAt), e.event.closesAt) : new Date(e.clockInAt.getTime() + 12 * 3_600_000);
    if (now.getTime() < close.getTime() + graceMinutes * 60_000) continue;
    // David 2026-12-10: they get the grace minutes after closing to break down the booth, paid, then they're clocked out.
    const out = new Date(close.getTime() + graceMinutes * 60_000);
    await clockOut(e.id, null, "event_closed", { at: out < e.clockInAt ? e.clockInAt : out });
    n++;
  }
  return n;
}

// ───────────── Pay periods ─────────────

/** Biweekly periods count from this Monday. */
const BIWEEKLY_ANCHOR = "2026-11-30";

export type PayPeriod = { from: string; to: string; label: string; offset: number };
/** offset 0 = the current period, -1 = the one before... `to` is the last day (inclusive). */
export function payPeriod(kind: "weekly" | "biweekly", offset = 0, now = new Date()): PayPeriod {
  const today = todayAz(now);
  const dow = (azAt(today, "12:00").getUTCDay() + 6) % 7; // Monday = 0
  let start = addDay(today, -dow);
  const len = kind === "biweekly" ? 14 : 7;
  if (kind === "biweekly") {
    const weeks = Math.round((azAt(start, "12:00").getTime() - azAt(BIWEEKLY_ANCHOR, "12:00").getTime()) / (7 * 86_400_000));
    if (((weeks % 2) + 2) % 2 === 1) start = addDay(start, -7);
  }
  const from = addDay(start, offset * len), to = addDay(from, len - 1);
  return { from, to, offset, label: offset === 0 ? "This pay period" : offset === -1 ? "Last pay period" : eventDays({ startDay: from, endDay: to }) };
}
export const periodLabel = (p: PayPeriod) => eventDays({ startDay: p.from, endDay: p.to });

// ───────────── Bonuses and pay ─────────────

/**
 * Ran = the deal's first sales appointment that wasn't cancelled or a no-show, once its time has passed (the leaderboard's "sit").
 * Sold = the deal's first contract that still counts (signed, not voided; deal not Cancelled/Closed Lost; project not cancelled).
 * Each pays once per deal, in the period it happened.
 */
const ranAppt = (now: Date): Prisma.AppointmentWhereInput => ({ type: "sales", status: { notIn: ["cancelled", "no_show"] }, startAt: { lt: now } });
const countedContract: Prisma.ContractWhereInput = { status: "signed", opportunity: { stage: { isLost: false }, NOT: { job: { is: { stage: { is: { key: "cancelled" } } } } } } };

export async function eventDeals(where: Prisma.OpportunityWhereInput, now = new Date()) {
  const opps = await db.opportunity.findMany({ where: { ...where, customer: { isTest: false } }, orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true, eventId: true, eventWorkerId: true, eventWorker2Id: true, customerId: true, stage: { select: { name: true, color: true, isLost: true } },
      customer: { select: { displayName: true, billingCity: true } }, event: { select: { id: true, name: true } }, eventWorker: { select: { id: true, name: true } }, eventWorker2: { select: { id: true, name: true } },
      appointments: { where: ranAppt(now), orderBy: { startAt: "asc" }, take: 1, select: { startAt: true } },
      contracts: { where: countedContract, orderBy: { signedAt: "asc" }, take: 1, select: { signedAt: true, total: true } } } });
  return opps.map((o) => ({ ...o, ranAt: o.appointments[0]?.startAt ?? null, soldAt: o.contracts[0]?.signedAt ?? null, soldTotal: o.contracts[0] ? Number(o.contracts[0].total) : 0 }));
}
export type EventDeal = Awaited<ReturnType<typeof eventDeals>>[number];

/** Brand ambassadors who get credit for a deal: the one who booked it, plus a teammate when two set it together (David 2026-12-09). */
export function creditedIds(d: { eventWorkerId: string | null; eventWorker2Id: string | null }) {
  return [...new Set([d.eventWorkerId, d.eventWorker2Id].filter((x): x is string => !!x))];
}
/** Share of the bonus this person gets: all of it, or half when two ambassadors teamed up. 0 when they aren't credited. */
export function creditShare(d: { eventWorkerId: string | null; eventWorker2Id: string | null }, userId: string) {
  const ids = creditedIds(d);
  return ids.includes(userId) ? 1 / ids.length : 0;
}
/** The other ambassador on a shared lead, for "split with …". */
export function creditPartner(d: { eventWorker: { id: string; name: string } | null; eventWorker2: { id: string; name: string } | null }, userId: string) {
  const other = [d.eventWorker, d.eventWorker2].find((w) => w && w.id !== userId);
  return other && [d.eventWorker, d.eventWorker2].some((w) => w?.id === userId) ? other : null;
}

export type PayRow = {
  userId: string; name: string; active: boolean; hourlyRate: number; ranBonus: number; soldBonus: number;
  hours: number; hourlyPay: number; miles: number; paidMiles: number; mileagePay: number; missingMiles: number;
  leads: number; ran: number; sold: number; shared: number; bonus: number; total: number; flags: number; onClock: boolean;
};

/**
 * David's bonus rule: one or the other per lead, $40 if it ran (a demo) or $100 if it sold.
 * A demo is paid in the period it ran; if it sells in a later period, that period pays the rest of the sold bonus
 * ($100 − $40 = $60), so each lead never pays more than the sold bonus in total.
 */
export function dealBonus(d: { ranAt: Date | null; soldAt: Date | null }, inP: (x: Date | null) => boolean, before: (x: Date | null) => boolean, b: { ranBonus: number; soldBonus: number }, share = 1) {
  // Two ambassadors who teamed up on a lead split it 50/50 (share 0.5), rounded to the cent.
  const part = (n: number) => Math.round(n * share * 100) / 100;
  if (inP(d.soldAt)) {
    const ranEarlier = before(d.ranAt);
    return { kind: "sold" as const, amount: part(Math.max(0, b.soldBonus - (ranEarlier ? b.ranBonus : 0))), topUp: ranEarlier, shared: share < 1 };
  }
  if (inP(d.ranAt) && !before(d.soldAt)) return { kind: "ran" as const, amount: part(b.ranBonus), topUp: false, shared: share < 1 };
  return null;
}

/** Mileage for one person: per day, miles driven minus the free miles, at the mileage rate. */
export function mileage(entries: { clockInAt: Date; miles: number | null }[], cfg: { mileageRate: number; deductMiles: number }) {
  const byDay = new Map<string, number>();
  for (const e of entries) byDay.set(todayAz(e.clockInAt), (byDay.get(todayAz(e.clockInAt)) ?? 0) + (e.miles ?? 0));
  let miles = 0, paid = 0;
  for (const m of byDay.values()) { miles += m; paid += Math.max(0, m - cfg.deductMiles); }
  const missing = [...byDay.entries()].filter(([day]) => !entries.some((e) => todayAz(e.clockInAt) === day && e.miles != null)).length;
  return { miles, paidMiles: paid, pay: Math.round(paid * cfg.mileageRate * 100) / 100, missingDays: missing };
}

/** One row per events team member for the period: hours × rate (each entry at the rate it was clocked in at) + bonuses. */
export async function payReport(period: { from: string; to: string }, opts: { userId?: string } = {}) {
  const cfg = await eventConfig();
  const start = azAt(period.from, "00:00"), end = azAt(addDay(period.to, 1), "00:00");
  const now = new Date();
  const staff = await db.eventStaff.findMany({ where: opts.userId ? { userId: opts.userId } : {}, include: { user: { select: { id: true, name: true, active: true, deletedAt: true } } } });
  const ids = staff.map((s) => s.userId);
  const [entries, deals] = await Promise.all([
    db.timeEntry.findMany({ where: { userId: { in: ids }, clockInAt: { gte: start, lt: end } }, orderBy: { clockInAt: "asc" }, include: { event: { select: { id: true, name: true } } } }),
    eventDeals({ OR: [{ eventWorkerId: { in: ids } }, { eventWorker2Id: { in: ids } }] }, now),
  ]);
  const inP = (d: Date | null) => !!d && d >= start && d < end;
  const before = (d: Date | null) => !!d && d < start;
  const rows: PayRow[] = staff.filter((s) => !s.user.deletedAt).map((s) => {
    const mine = entries.filter((e) => e.userId === s.userId);
    const hours = mine.reduce((a, e) => a + hoursOf(e, now), 0);
    const hourlyPay = mine.reduce((a, e) => a + hoursOf(e, now) * Number(e.hourlyRate), 0);
    const myDeals = deals.filter((d) => creditShare(d, s.userId) > 0);
    const ranBonus = s.ranBonus != null ? Number(s.ranBonus) : cfg.ranBonus, soldBonus = s.soldBonus != null ? Number(s.soldBonus) : cfg.soldBonus;
    const paid = myDeals.map((d) => dealBonus(d, inP, before, { ranBonus, soldBonus }, creditShare(d, s.userId))).filter((x) => !!x);
    const ran = paid.filter((x) => x.kind === "ran").length, sold = paid.filter((x) => x.kind === "sold").length;
    const bonus = paid.reduce((a, x) => a + x.amount, 0);
    const miles = mileage(mine, cfg);
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return { userId: s.userId, name: s.user.name, active: s.active && s.user.active, hourlyRate: Number(s.hourlyRate), ranBonus, soldBonus,
      hours: r2(hours), hourlyPay: r2(hourlyPay), miles: r2(miles.miles), paidMiles: r2(miles.paidMiles), mileagePay: miles.pay, missingMiles: miles.missingDays,
      leads: myDeals.filter((d) => inP(d.createdAt)).length, ran, sold, shared: paid.filter((x) => x.shared).length, bonus: r2(bonus), total: r2(hourlyPay + bonus + miles.pay),
      flags: mine.filter((e) => e.flag).length, onClock: mine.some((e) => !e.clockOutAt) };
  }).sort((a, b) => Number(b.active) - Number(a.active) || b.total - a.total || a.name.localeCompare(b.name));
  return { rows, entries, deals: deals.filter((d) => inP(d.createdAt) || inP(d.ranAt) || inP(d.soldAt)), inPeriod: inP, before, cfg };
}

/** Leads, ran, sold and revenue for one event or many. */
export async function eventStats(eventIds: string[]) {
  const deals = await eventDeals({ eventId: { in: eventIds } });
  const by = new Map<string, { leads: number; ran: number; sold: number; revenue: number }>();
  for (const id of eventIds) by.set(id, { leads: 0, ran: 0, sold: 0, revenue: 0 });
  for (const d of deals) {
    const s = by.get(d.eventId!);
    if (!s) continue;
    s.leads++; if (d.ranAt) s.ran++; if (d.soldAt) { s.sold++; s.revenue += d.soldTotal; }
  }
  return { by, deals };
}

/**
 * Anyone given the Brand Ambassador role (e.g. Arash onboarding them in Settings › Users) joins the events team on their own,
 * so they show in every "Brand ambassador" dropdown right away (Ron, 2026-12-09). Pay starts at $0/hr until set on Events › Team.
 * Someone taken off the team stays off: this only adds people who were never on it.
 */
export async function addNewAmbassadors() {
  const fresh = await db.user.findMany({ where: { active: true, deletedAt: null, role: { key: "event_staff" }, eventStaff: { is: null } }, select: { id: true } });
  if (fresh.length) await db.eventStaff.createMany({ data: fresh.map((u) => ({ userId: u.id })), skipDuplicates: true });
}

/** The events team: everyone with pay set up, active first. */
/** Home addresses are private to managers (mileage only): left out of every events-team read that isn't the manager's. */
export const HOME_OMIT = { homeStreet: true, homeCity: true, homeState: true, homeZip: true, homeLat: true, homeLng: true } as const;

export const eventTeam = async (opts: { activeOnly?: boolean } = {}) => { await addNewAmbassadors().catch((e) => console.error("addNewAmbassadors", e)); return db.eventStaff.findMany({
  where: { user: { deletedAt: null, ...(opts.activeOnly ? { active: true } : {}) }, ...(opts.activeOnly ? { active: true } : {}) },
  // Home addresses are private to managers (mileage only), so they never ride along to lead forms or event pages.
  omit: HOME_OMIT,
  include: { user: { select: { id: true, name: true, phone: true, email: true, active: true, role: { select: { name: true } } } } }, orderBy: { user: { name: "asc" } } }); };

/** Everything the clock in / clock out card needs, or null for people who aren't on the events team. */
export async function clockCardFor(userId: string) {
  const [staff, entry, events] = await Promise.all([db.eventStaff.findUnique({ where: { userId }, omit: HOME_OMIT }), openEntry(userId), eventsToday()]);
  if (!entry && !staff?.active) return null;
  const now = new Date(), day = todayAz(now);
  const open = events.filter((e) => now < azAt(day, e.closesAt));
  const mine = open.length ? await db.eventShift.findFirst({ where: { userId, eventId: { in: open.map((e) => e.id) } } }) : null;
  return {
    entry: entry ? { id: entry.id, eventName: entry.event?.name ?? "Event", since: entry.clockInAt.toISOString(), sinceLabel: timeLabel(entry.clockInAt), fenced: !!entry.event && hasFence(entry.event) } : null,
    events: open.map((e) => ({ id: e.id, name: e.name, venue: e.venue, hours: `${hhmmLabel(e.opensAt)}–${hhmmLabel(e.closesAt)}` })),
    defaultEventId: mine?.eventId ?? null,
  };
}

/** Events with the same name are the same event in different years ("Home Show 2025" = "Home Show 2026"). */
export const eventKey = (name: string) => name.toLowerCase().replace(/\b(19|20)\d{2}\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** An event to book again, with every contact from all its past years (newest first, no repeats). */
export async function eventToRepeat(id: string) {
  const ev = await db.event.findUnique({ where: { id } });
  if (!ev) return null;
  const word = eventKey(ev.name).split(" ").sort((a, b) => b.length - a.length)[0] ?? "";
  const family = (await db.event.findMany({ where: { name: { contains: word, mode: "insensitive" } }, orderBy: { startDay: "desc" }, include: { contacts: { orderBy: { order: "asc" } } } }))
    .filter((e) => eventKey(e.name) === eventKey(ev.name));
  const seen = new Set<string>();
  const contacts = [...family.filter((e) => e.id === id), ...family.filter((e) => e.id !== id)].flatMap((e) => e.contacts)
    .filter((c) => { const k = `${c.name.toLowerCase()}|${c.phone ?? c.email ?? ""}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return { ...ev, contacts };
}
