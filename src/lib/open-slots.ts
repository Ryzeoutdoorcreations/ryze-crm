/**
 * Open slots (David, 2026-12-01): replaces the manager's daily "#open_slots" Slack post ("Thursday 3rd: We need TWELVE!
 * 8, 8, 8, 11, 1, 1, 1, 1, 3, 3, 5, 5", one number per open appointment, by start time). The board works it out live:
 * how many sales appointments each start time can take that day, minus the ones already booked. Brand ambassadors and
 * setters see it and tap a time to book a lead into it.
 *
 * Managers set the start times, how many each time takes on each day of the week, and can change any single date.
 */
import "server-only";
import { db } from "./db";
import { audit } from "./audit";
import { regionOf, REGION_NAMES } from "./geo";
import { addDay, azAt, todayAz, TZ } from "./events";

const KEY = "slots.open";
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export type SlotConfig = {
  /** Every start time used on any day (for lists that need one set of times). Worked out from week and dates. */
  times: string[]; // "HH:MM", Arizona time
  /** Each day of the week's own start times and how many appointments each takes ("0" = Sunday … "6" = Saturday).
   * A day with no times is closed. (David, 2026-12-02: Saturday runs 9, 11, 1, 3 while weekdays run 8, 11, 1, 3, 5.) */
  week: Record<string, Record<string, number>>;
  /** One-off changes for a single date (a rep off, a holiday): that date's own times and counts. Wins over the week. */
  dates: Record<string, Record<string, number>>;
  daysAhead: number; // today plus this many days are shown
};

/** How far ahead a board can show: three months (Ron, 2026-12-11: Tucson trips are planned well ahead; it was three weeks). */
export const MAX_DAYS_AHEAD = 90;
/** How far ahead a manager can set one date's own times, even past what the board shows. */
export const MAX_DATE_AHEAD = 365;

/** The start times in the manager's Slack posts: 8, 11, 1, 3 and 5. */
export const DEFAULT_TIMES = ["08:00", "11:00", "13:00", "15:00", "17:00"];
export const DOW_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const count = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(50, Math.max(0, n)) : 0; };
/** A day's times: valid "HH:MM" keys with at least one appointment, in time order. 0 = that time isn't used. */
export const cleanDay = (m: unknown): Record<string, number> => {
  const src = m && typeof m === "object" ? (m as Record<string, unknown>) : {};
  return Object.fromEntries(Object.entries(src).filter(([t]) => HHMM.test(t)).map(([t, n]) => [t, count(n)] as const)
    .filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b)).slice(0, 12));
};

export function normalizeSlots(v: Partial<SlotConfig> | null | undefined, fallbackPerTime = 1): SlotConfig {
  // Nothing saved yet: Monday to Saturday at 8, 11, 1, 3 and 5, each taking one appointment per sales rep; Sunday closed.
  const week = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d),
    v?.week ? cleanDay(v.week[String(d)]) : d === 0 ? {} : Object.fromEntries(DEFAULT_TIMES.map((t) => [t, fallbackPerTime]))]));
  const today = todayAz();
  const dates = Object.fromEntries(Object.entries(v?.dates ?? {}).filter(([d]) => YMD.test(d) && d >= addDay(today, -7)).map(([d, m]) => [d, cleanDay(m)]));
  const times = [...new Set([...Object.values(week), ...Object.values(dates)].flatMap((m) => Object.keys(m)))].sort();
  const daysAhead = Math.min(MAX_DAYS_AHEAD, Math.max(1, Math.round(Number(v?.daysAhead ?? 6)) || 6));
  return { times, week, dates, daysAhead };
}

const salesReps = () => db.user.count({ where: { active: true, deletedAt: null, role: { key: "sales_rep" } } });

// ───────── Out-of-town areas (David, 2026-12-11) ─────────
// Tucson (and any other far-away region a manager turns on) gets its own booking section: its own start times and
// numbers, and only appointments whose address is in that region count toward it. Those appointments no longer use
// up the Phoenix-area slots. The usual board ("Phoenix area") is everything else, as before.

const AREAS_KEY = "slots.areas";
/** Regions far enough away to have their own board. Tucson is on until a manager changes it. */
export const AREA_CHOICES = REGION_NAMES.filter((r) => ["Tucson", "Pinal / South", "White Mountains", "Northern AZ"].includes(r));
const DEFAULT_AREAS = ["Tucson"];
export type SlotArea = { key: string; name: string; regions: string[] };
/** The usual board: every address that isn't in an out-of-town area. */
export const MAIN_AREA: SlotArea = { key: "", name: "Phoenix area", regions: [] };
export const areaKey = (region: string) => region.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export async function outOfTownAreas(): Promise<SlotArea[]> {
  const row = await db.setting.findUnique({ where: { key: AREAS_KEY } });
  const v = row?.value as { regions?: unknown } | undefined;
  const regions = Array.isArray(v?.regions) ? (v.regions as unknown[]).map(String).filter((r) => AREA_CHOICES.includes(r)) : DEFAULT_AREAS;
  return regions.map((r) => ({ key: areaKey(r), name: r, regions: [r] }));
}

export async function saveOutOfTownAreas(regions: string[], userId: string) {
  const value = { regions: [...new Set(regions)].filter((r) => AREA_CHOICES.includes(r)) };
  await db.setting.upsert({ where: { key: AREAS_KEY }, update: { value, updatedById: userId }, create: { key: AREAS_KEY, value, updatedById: userId } });
  await audit(userId, "setting", AREAS_KEY, "update", value);
}

/** Which board an address belongs to: an out-of-town area's key, or "" for the usual Phoenix-area board. */
export const areaFor = (areas: SlotArea[], city?: string | null, zip?: string | null) => {
  const region = regionOf(city?.trim() || null, zip);
  return (region && areas.find((a) => a.regions.includes(region))?.key) || "";
};
/** The area for a ?area= value; unknown keys fall back to the usual board. */
export const pickArea = (areas: SlotArea[], key?: string | null) => areas.find((a) => a.key === key) ?? MAIN_AREA;

const keyFor = (area = "") => (area ? `${KEY}.${area}` : KEY);

export async function slotConfig(area = ""): Promise<SlotConfig & { saved: boolean }> {
  const row = await db.setting.findUnique({ where: { key: keyFor(area) } });
  if (row) return { ...normalizeSlots(row.value as Partial<SlotConfig>), saved: true };
  if (area) {
    // An out-of-town area nobody has set up yet: the usual weekly times, one appointment each, so setters can book right away.
    const main = await slotConfig();
    const week = Object.fromEntries(Object.entries(main.week).map(([d, m]) => [d, Object.fromEntries(Object.keys(m).map((t) => [t, 1]))]));
    return { ...normalizeSlots({ week, daysAhead: main.daysAhead }), saved: false };
  }
  return { ...normalizeSlots(null, Math.max(1, await salesReps())), saved: false };
}

export async function saveSlotConfig(c: Partial<SlotConfig>, userId: string, area = "") {
  const cur: Partial<SlotConfig> = await slotConfig(area);
  const value = normalizeSlots({ ...cur, ...c });
  delete (value as Partial<SlotConfig>).times; // worked out again on every read
  const key = keyFor(area);
  await db.setting.upsert({ where: { key }, update: { value, updatedById: userId }, create: { key, value, updatedById: userId } });
  await audit(userId, "setting", key, "update", value);
  return value;
}

export { canSeeSlots, canManageSlots } from "./slot-access";

// ───────── The board ─────────

export type Slot = { time: string; capacity: number; booked: number; open: number; past: boolean; /** Bookings at this time by region (from the customer's address) */ regions: Record<string, number> };
export type SlotDay = { date: string; changed: boolean; slots: Slot[]; open: number; booked: number; capacity: number; /** Sales reps with time off that day */ off: string[] };

const azHHMM = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
const minutes = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

/** The start time an appointment counts toward: the closest one (a 1:30 booking fills a 1:00 slot). */
export function slotFor(times: string[], hhmm: string) {
  const at = minutes(hhmm);
  return times.reduce((best, t) => (Math.abs(minutes(t) - at) < Math.abs(minutes(best) - at) ? t : best), times[0]);
}

/** Capacity for one date: the one-off change for that date, or that day of the week. */
export const capacityFor = (c: SlotConfig, date: string) => c.dates[date] ?? c.week[String(azAt(date, "12:00").getUTCDay())] ?? {};

/** Every day from today through daysAhead, with each time's capacity, bookings and what's still open.
 *  `area` picks the board: "" is the usual Phoenix-area one, else an out-of-town area's key (only its addresses count). */
export async function slotBoard(c?: SlotConfig, now = new Date(), area = ""): Promise<SlotDay[]> {
  const cfg = c ?? (await slotConfig(area));
  const today = todayAz(now);
  const last = addDay(today, cfg.daysAhead);
  const areas = await outOfTownAreas();
  const all = cfg.times.length ? await db.appointment.findMany({
    where: { type: "sales", status: { not: "cancelled" }, customer: { isTest: false }, startAt: { gte: azAt(today, "00:00"), lt: azAt(addDay(last, 1), "00:00") } },
    select: { startAt: true, customer: { select: { billingCity: true, billingZip: true } }, opportunity: { select: { property: { select: { city: true, zip: true } } } } } }) : [];
  const appts = all.filter((a) => {
    const p = a.opportunity?.property;
    return (p?.city || p?.zip ? areaFor(areas, p.city, p.zip) : areaFor(areas, a.customer.billingCity, a.customer.billingZip)) === area;
  });
  // Sales reps with time off: each one off during a start time takes one appointment out of it (David, 2026-12-02).
  // Busy times from a rep's own Google Calendar (source "google") count the same way. Out-of-town boards are set by hand
  // (whoever drives down that day), so time off only comes off the usual board.
  const off = cfg.times.length && !area ? await db.timeOff.findMany({
    where: { startAt: { lt: azAt(addDay(last, 1), "00:00") }, endAt: { gt: azAt(today, "00:00") }, user: { active: true, deletedAt: null, role: { key: "sales_rep" } } },
    select: { userId: true, startAt: true, endAt: true, source: true, user: { select: { name: true } } } }) : [];
  /** Distinct reps off at a start time (an appointment there runs about 90 minutes). */
  const offAt = (d: string, t: string) => {
    const s = azAt(d, t), e = new Date(s.getTime() + 90 * 60_000);
    return new Set(off.filter((o) => o.startAt < e && o.endAt > s).map((o) => o.userId)).size;
  };
  const booked = new Map<string, number>();
  const regions = new Map<string, Record<string, number>>();
  for (const a of appts) {
    // Counts toward that day's own nearest start time (a 1:30 booking fills a 1:00 slot).
    const d = a.startAt.toLocaleDateString("en-CA", { timeZone: TZ }), dayTimes = Object.keys(capacityFor(cfg, d));
    const k = `${d} ${slotFor(dayTimes.length ? dayTimes : cfg.times, azHHMM(a.startAt))}`;
    booked.set(k, (booked.get(k) ?? 0) + 1);
    const p = a.opportunity?.property;
    const region = p?.city || p?.zip ? regionOf(p.city, p.zip) : regionOf(a.customer.billingCity, a.customer.billingZip);
    if (region) { const r = regions.get(k) ?? {}; r[region] = (r[region] ?? 0) + 1; regions.set(k, r); }
  }
  const days: SlotDay[] = [];
  for (let d = today; d <= last; d = addDay(d, 1)) {
    const cap = capacityFor(cfg, d);
    // That day's own times, plus any other time that somehow has bookings (so nothing booked goes missing).
    const dayTimes = [...new Set([...Object.keys(cap), ...cfg.times.filter((t) => booked.has(`${d} ${t}`))])].sort();
    const slots = dayTimes.map((t) => {
      const capacity = Math.max(0, (cap[t] ?? 0) - offAt(d, t)), b = booked.get(`${d} ${t}`) ?? 0;
      const past = azAt(d, t) <= now;
      return { time: t, capacity, booked: b, open: past ? 0 : Math.max(0, capacity - b), past, regions: regions.get(`${d} ${t}`) ?? {} };
    });
    const dayOff = [...new Set(off.filter((o) => !o.source && o.startAt < azAt(addDay(d, 1), "00:00") && o.endAt > azAt(d, "00:00")).map((o) => o.user.name))];
    days.push({ date: d, changed: !!cfg.dates[d], off: dayOff, slots, open: slots.reduce((n, s) => n + s.open, 0),
      booked: slots.reduce((n, s) => n + s.booked, 0), capacity: slots.reduce((n, s) => n + s.capacity, 0) });
  }
  return days;
}

// ───────── Words, for the board and the Messages post ─────────

const WORDS = ["ZERO", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE", "TEN", "ELEVEN", "TWELVE", "THIRTEEN", "FOURTEEN",
  "FIFTEEN", "SIXTEEN", "SEVENTEEN", "EIGHTEEN", "NINETEEN", "TWENTY"];
export const countWord = (n: number) => WORDS[n] ?? String(n);
/** "8", "11", "1", "5:30": how the team writes times. */
export const shortTime = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""}`; };
export const timeLabel = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`; };
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
export const dayName = (date: string, today = todayAz()) =>
  date === today ? "Today" : date === addDay(today, 1) ? "Tomorrow" : azAt(date, "12:00").toLocaleDateString("en-US", { timeZone: TZ, weekday: "long" });
export const dayLong = (date: string) => `${azAt(date, "12:00").toLocaleDateString("en-US", { timeZone: TZ, weekday: "long" })} ${ordinal(Number(date.slice(8)))}`;

/** The board as a message, in the same shape as the old Slack post. */
export function slotsText(days: SlotDay[], url?: string, areaName?: string) {
  const lines = days.filter((d) => d.open > 0).map((d) => `${dayLong(d.date)}: We need ${countWord(d.open)}! ${d.slots.flatMap((s) => Array(s.open).fill(shortTime(s.time))).join(", ")}`);
  const total = days.reduce((n, d) => n + d.open, 0);
  const head = areaName ? `${areaName} open slots` : "Open slots";
  if (!lines.length) return `${head}: every time is full right now. 🎉`;
  return [`${head}: we need ${total} appointment${total === 1 ? "" : "s"}!`, "", ...lines, ...(url ? ["", `Tap a time to book it: ${url}`] : [])].join("\n");
}
