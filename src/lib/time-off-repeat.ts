/**
 * Time off for several days at once (David, 2026-12-09): pick any dates, or repeat on set weekdays every week (or every
 * other week) until an end date. Pure date maths so the form can preview the days and the server books the same list.
 * Days are Arizona "YYYY-MM-DD" strings; Arizona never changes clocks, so noon UTC-7 is always the same calendar day.
 */

export type Repeat =
  | { mode: "once" }
  | { mode: "dates"; dates: string[] }
  | { mode: "weekly"; weekdays: number[]; every: number; until: string };

/** The most days one booking can make, so a typo in the end date can't fill years of calendar. */
export const MAX_SERIES_DAYS = 120;

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const noon = (day: string) => new Date(`${day}T12:00:00-07:00`);
const fmt = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
export const plusDays = (day: string, n: number) => fmt(new Date(noon(day).getTime() + n * 86_400_000));
/** 0 = Sunday … 6 = Saturday. */
export const weekdayOf = (day: string) => noon(day).getUTCDay();
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Every day the booking covers, sorted, no repeats. Throws a plain-English error when the choice makes no days. */
export function seriesDays(first: string, r: Repeat): string[] {
  if (r.mode === "once") return YMD.test(first) ? [first] : [];
  if (r.mode === "dates") {
    const days = [...new Set(r.dates.filter((d) => YMD.test(d)))].sort();
    if (!days.length) throw new Error("Tap at least one day.");
    if (days.length > MAX_SERIES_DAYS) throw new Error(`That's more than ${MAX_SERIES_DAYS} days. Book it in smaller pieces.`);
    return days;
  }
  if (!YMD.test(first)) throw new Error("Pick the first day.");
  if (!YMD.test(r.until)) throw new Error("Pick the day it stops repeating.");
  if (r.until < first) throw new Error("The repeat has to end on or after the first day.");
  const weekdays = new Set(r.weekdays.filter((n) => n >= 0 && n <= 6));
  if (!weekdays.size) throw new Error("Pick at least one day of the week.");
  const every = r.every === 2 ? 2 : 1;
  // Weeks count from the Sunday of the first day's week, so "every other week" keeps the same rhythm all along.
  const weekStart = plusDays(first, -weekdayOf(first));
  const days: string[] = [];
  for (let d = first, i = 0; d <= r.until && i < 800; d = plusDays(d, 1), i++) {
    const week = Math.round((noon(d).getTime() - noon(weekStart).getTime()) / 86_400_000 / 7 - weekdayOf(d) / 7);
    if (weekdays.has(weekdayOf(d)) && week % every === 0) days.push(d);
    if (days.length > MAX_SERIES_DAYS) throw new Error(`That repeat makes more than ${MAX_SERIES_DAYS} days. Pick an earlier end date.`);
  }
  if (!days.length) throw new Error("None of the picked weekdays fall between the first day and the end date.");
  return days;
}

/** "Tue, Dec 9" */
export const shortDay = (day: string) => noon(day).toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric" });
