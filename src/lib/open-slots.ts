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
import { addDay, azAt, todayAz, TZ } from "./events";

const KEY = "slots.open";
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export type SlotConfig = {
  times: string[]; // "HH:MM", Arizona time
  /** Appointments each time takes, by day of the week ("0" = Sunday … "6" = Saturday). A missing time = 0. */
  week: Record<string, Record<string, number>>;
  /** One-off changes for a single date (a rep off, a holiday). Wins over the week. */
  dates: Record<string, Record<string, number>>;
  daysAhead: number; // today plus this many days are shown
};

/** The start times in the manager's Slack posts: 8, 11, 1, 3 and 5. */
export const DEFAULT_TIMES = ["08:00", "11:00", "13:00", "15:00", "17:00"];
export const DOW_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const count = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(50, Math.max(0, n)) : 0; };
const cleanMap = (m: unknown, times: string[]) => {
  const src = m && typeof m === "object" ? (m as Record<string, unknown>) : {};
  return Object.fromEntries(times.map((t) => [t, count(src[t])]));
};

export function normalizeSlots(v: Partial<SlotConfig> | null | undefined, fallbackPerTime = 1): SlotConfig {
  const times = Array.isArray(v?.times) ? [...new Set(v.times.map(String).filter((t) => HHMM.test(t)))].sort().slice(0, 12) : DEFAULT_TIMES;
  // Nothing saved yet: Monday to Saturday, every time takes one appointment per sales rep; Sunday closed.
  const week = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d),
    v?.week ? cleanMap(v.week[String(d)], times) : Object.fromEntries(times.map((t) => [t, d === 0 ? 0 : fallbackPerTime]))]));
  const today = todayAz();
  const dates = Object.fromEntries(Object.entries(v?.dates ?? {}).filter(([d]) => YMD.test(d) && d >= addDay(today, -7)).map(([d, m]) => [d, cleanMap(m, times)]));
  const daysAhead = Math.min(21, Math.max(1, Math.round(Number(v?.daysAhead ?? 6)) || 6));
  return { times, week, dates, daysAhead };
}

const salesReps = () => db.user.count({ where: { active: true, deletedAt: null, role: { key: "sales_rep" } } });

export async function slotConfig(): Promise<SlotConfig & { saved: boolean }> {
  const row = await db.setting.findUnique({ where: { key: KEY } });
  if (row) return { ...normalizeSlots(row.value as Partial<SlotConfig>), saved: true };
  return { ...normalizeSlots(null, Math.max(1, await salesReps())), saved: false };
}

export async function saveSlotConfig(c: Partial<SlotConfig>, userId: string) {
  const cur: Partial<SlotConfig> = await slotConfig();
  const value = normalizeSlots({ ...cur, ...c });
  await db.setting.upsert({ where: { key: KEY }, update: { value, updatedById: userId }, create: { key: KEY, value, updatedById: userId } });
  await audit(userId, "setting", KEY, "update", value);
  return value;
}

export { canSeeSlots, canManageSlots } from "./slot-access";

// ───────── The board ─────────

export type Slot = { time: string; capacity: number; booked: number; open: number; past: boolean };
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

/** Every day from today through daysAhead, with each time's capacity, bookings and what's still open. */
export async function slotBoard(c?: SlotConfig, now = new Date()): Promise<SlotDay[]> {
  const cfg = c ?? (await slotConfig());
  const today = todayAz(now);
  const last = addDay(today, cfg.daysAhead);
  const appts = cfg.times.length ? await db.appointment.findMany({
    where: { type: "sales", status: { not: "cancelled" }, startAt: { gte: azAt(today, "00:00"), lt: azAt(addDay(last, 1), "00:00") } },
    select: { startAt: true } }) : [];
  // Sales reps with time off: each one off during a start time takes one appointment out of it (David, 2026-12-02).
  const off = cfg.times.length ? await db.timeOff.findMany({
    where: { startAt: { lt: azAt(addDay(last, 1), "00:00") }, endAt: { gt: azAt(today, "00:00") }, user: { active: true, deletedAt: null, role: { key: "sales_rep" } } },
    select: { userId: true, startAt: true, endAt: true, user: { select: { name: true } } } }) : [];
  /** Distinct reps off at a start time (an appointment there runs about 90 minutes). */
  const offAt = (d: string, t: string) => {
    const s = azAt(d, t), e = new Date(s.getTime() + 90 * 60_000);
    return new Set(off.filter((o) => o.startAt < e && o.endAt > s).map((o) => o.userId)).size;
  };
  const booked = new Map<string, number>();
  for (const a of appts) {
    const k = `${a.startAt.toLocaleDateString("en-CA", { timeZone: TZ })} ${slotFor(cfg.times, azHHMM(a.startAt))}`;
    booked.set(k, (booked.get(k) ?? 0) + 1);
  }
  const days: SlotDay[] = [];
  for (let d = today; d <= last; d = addDay(d, 1)) {
    const cap = capacityFor(cfg, d);
    const slots = cfg.times.map((t) => {
      const capacity = Math.max(0, (cap[t] ?? 0) - offAt(d, t)), b = booked.get(`${d} ${t}`) ?? 0;
      const past = azAt(d, t) <= now;
      return { time: t, capacity, booked: b, open: past ? 0 : Math.max(0, capacity - b), past };
    });
    const dayOff = [...new Set(off.filter((o) => o.startAt < azAt(addDay(d, 1), "00:00") && o.endAt > azAt(d, "00:00")).map((o) => o.user.name))];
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
export function slotsText(days: SlotDay[], url?: string) {
  const lines = days.filter((d) => d.open > 0).map((d) => `${dayLong(d.date)}: We need ${countWord(d.open)}! ${d.slots.flatMap((s) => Array(s.open).fill(shortTime(s.time))).join(", ")}`);
  const total = days.reduce((n, d) => n + d.open, 0);
  if (!lines.length) return "Open slots: every time is full right now. 🎉";
  return [`Open slots: we need ${total} appointment${total === 1 ? "" : "s"}!`, "", ...lines, ...(url ? ["", `Tap a time to book it: ${url}`] : [])].join("\n");
}
