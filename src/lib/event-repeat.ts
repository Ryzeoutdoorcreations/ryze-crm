/**
 * Repeating events for the events team (David, 2026-12-30: "schedule the same event again or make it recurring").
 * Pure date maths, so the form can preview the dates and the server adds the same list. One Event is made per date.
 * Days are Arizona "YYYY-MM-DD" strings.
 */
import { MAX_SERIES_DAYS, plusDays, seriesDays, weekdayOf, type Repeat } from "./time-off-repeat";

/** Same weekday of the month ("2nd Saturday"), the last one of the month, or the same date ("the 14th"). */
export type MonthlyOn = "nth" | "last" | "date";
export type EventRepeat = Repeat | { mode: "monthly"; on: MonthlyOn; until: string };
export type EventDates = { startDay: string; endDay: string };

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const pad = (n: number) => String(n).padStart(2, "0");
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const gap = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

/** The ways "every month" can follow from the first day. A 5th Saturday only offers "last", since most months have no 5th. */
export function monthlyChoices(first: string): { on: MonthlyOn; label: string }[] {
  if (!YMD.test(first)) return [];
  const [y, m, d] = first.split("-").map(Number), day = LONG[weekdayOf(first)], n = Math.ceil(d / 7);
  return [
    ...(n <= 4 ? [{ on: "nth" as const, label: `The ${ordinal(n)} ${day} of the month` }] : []),
    ...(d + 7 > daysIn(y, m) ? [{ on: "last" as const, label: `The last ${day} of the month` }] : []),
    { on: "date", label: `The ${ordinal(d)} of the month` },
  ];
}

function monthlyDays(first: string, on: MonthlyOn, until: string): string[] {
  if (!YMD.test(first)) throw new Error("Pick the first day.");
  if (!YMD.test(until)) throw new Error("Pick the day it stops repeating.");
  if (until < first) throw new Error("The repeat has to end on or after the first day.");
  const kind = monthlyChoices(first).some((c) => c.on === on) ? on : monthlyChoices(first)[0].on;
  const [y0, m0, d0] = first.split("-").map(Number), wd = weekdayOf(first), n = Math.ceil(d0 / 7);
  const days: string[] = [];
  for (let i = 0; ; i++) {
    const y = y0 + Math.floor((m0 - 1 + i) / 12), m = ((m0 - 1 + i) % 12) + 1, len = daysIn(y, m), month = `${y}-${pad(m)}`;
    if (`${month}-01` > until) break;
    let d = d0;
    if (kind !== "date") {
      const firstOne = 1 + ((wd - weekdayOf(`${month}-01`) + 7) % 7);
      d = kind === "nth" ? firstOne + (n - 1) * 7 : firstOne + Math.floor((len - firstOne) / 7) * 7;
    }
    // "The 31st" skips months that don't have one.
    if (d <= len && `${month}-${pad(d)}` <= until) days.push(`${month}-${pad(d)}`);
    if (days.length > MAX_SERIES_DAYS) throw new Error(`That repeat makes more than ${MAX_SERIES_DAYS} dates. Pick an earlier end date.`);
  }
  return days;
}

/** Every date the event is on, in order. A show over several days (Fri – Sun) keeps its length each month. */
export function eventDates(first: string, last: string, r: EventRepeat): EventDates[] {
  if (r.mode === "once") return [{ startDay: first, endDay: last || first }];
  if (r.mode !== "monthly") return seriesDays(first, r).map((d) => ({ startDay: d, endDay: d }));
  const starts = monthlyDays(first, r.on, r.until), length = last ? gap(first, last) : 0;
  if (length < 0) throw new Error("The last day can't be before the first day.");
  if (length >= 28) throw new Error("An event that repeats every month can't run longer than 4 weeks.");
  return starts.map((d) => ({ startDay: d, endDay: plusDays(d, length) }));
}

/** One total split evenly over the dates, to the cent (David's event list gives one cost for the month's dates). */
export function splitCost(total: number, dates: number): number[] {
  const cents = Math.round(total * 100), each = Math.floor(cents / dates), extra = cents - each * dates;
  return Array.from({ length: dates }, (_, i) => (each + (i < extra ? 1 : 0)) / 100);
}
