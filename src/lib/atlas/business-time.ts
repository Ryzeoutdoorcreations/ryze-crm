/**
 * Business-hour deadlines in Arizona time (ATLAS package §4, test T06). Pure. Arizona doesn't use daylight saving, so
 * local time is always UTC−7. Elapsed (wall-clock) time is reported separately and is never paused.
 */
import type { AtlasPolicy } from "./policy";

const OFFSET = 7 * 3_600_000;
const MIN = 60_000, DAY = 86_400_000;
type Calendar = AtlasPolicy["calendar"];

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/** Midnight (Arizona) of the day holding `t`, as a UTC timestamp. */
const azMidnight = (t: number) => Math.floor((t - OFFSET) / DAY) * DAY + OFFSET;
const azYmd = (t: number) => new Date(t - OFFSET).toISOString().slice(0, 10);
const azDow = (t: number) => new Date(t - OFFSET).getUTCDay();

export const isWorkday = (t: number, c: Calendar) => c.workdays.includes(azDow(t)) && !c.holidays.includes(azYmd(t));
/** Business minutes in one workday. */
export const workdayMinutes = (c: Calendar) => toMin(c.end) - toMin(c.start);

/**
 * The moment `hours` business hours after `from`. 0 hours = `from` itself (P1 is immediate whatever the calendar).
 * Time outside work hours, weekends and holidays doesn't count. Gives up after 2 years (calendar with no workdays).
 */
export function addBusinessHours(from: Date, hours: number, c: Calendar): Date {
  if (hours <= 0) return from;
  let left = Math.round(hours * 60);
  let t = from.getTime();
  const s = toMin(c.start), e = toMin(c.end);
  for (let i = 0; i < 800 && left > 0; i++) {
    const mid = azMidnight(t);
    if (isWorkday(mid, c)) {
      const open = mid + s * MIN, close = mid + e * MIN;
      const begin = Math.max(t, open);
      if (begin < close) {
        const take = Math.min(left, Math.floor((close - begin) / MIN));
        left -= take;
        t = begin + take * MIN;
        if (left === 0) return new Date(t);
      }
    }
    t = mid + DAY; // next Arizona midnight
  }
  throw new Error("The work calendar has no working time in the next two years.");
}
export const addBusinessDays = (from: Date, days: number, c: Calendar) => addBusinessHours(from, days * workdayMinutes(c) / 60, c);

/** Business minutes between two moments (for "how long has this waited in business time"). */
export function businessMinutesBetween(a: Date, b: Date, c: Calendar): number {
  if (b <= a) return 0;
  const s = toMin(c.start), e = toMin(c.end);
  let total = 0;
  for (let mid = azMidnight(a.getTime()); mid < b.getTime(); mid += DAY) {
    if (!isWorkday(mid, c)) continue;
    const lo = Math.max(a.getTime(), mid + s * MIN), hi = Math.min(b.getTime(), mid + e * MIN);
    if (hi > lo) total += Math.floor((hi - lo) / MIN);
  }
  return total;
}
