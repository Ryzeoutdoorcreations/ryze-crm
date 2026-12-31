/**
 * Commission payday (David 2026-12-09): a finalized rep commission goes out on the next payday after it's
 * finalized. Paydays are a weekday, every week or every other week (every other Friday by default). Dates are Arizona days;
 * a payday is stored at noon Arizona time so it never slips a day in any time zone.
 */
import { getSetting } from "./settings";

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export type PaySchedule = { weekday: number; frequency: "weekly" | "biweekly"; anchor: string };

const DAY = 86_400_000;
/** The Arizona calendar day of a moment, as YYYY-MM-DD. */
export const azDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
/** Noon Arizona time (UTC-7 all year) on a YYYY-MM-DD day. */
export const azNoon = (day: string) => new Date(`${day}T12:00:00-07:00`);
const dayNum = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY);

export async function paySchedule(): Promise<PaySchedule> {
  const [weekday, frequency, anchor] = await Promise.all([getSetting("commissions.payWeekday"), getSetting("commissions.payFrequency"), getSetting("commissions.payAnchor")]);
  const wd = Math.min(6, Math.max(0, Math.round(Number(weekday) || 0)));
  return { weekday: wd, frequency: frequency === "biweekly" ? "biweekly" : "weekly", anchor: /^\d{4}-\d{2}-\d{2}$/.test(anchor) ? anchor : "2026-12-11" };
}

/** The first payday strictly after the given moment's Arizona day. */
export function nextPayday(s: PaySchedule, from: Date = new Date()): Date {
  const start = dayNum(azDay(from)) + 1;
  const anchor = dayNum(s.anchor);
  for (let n = start; n < start + 15; n++) {
    const wd = new Date(n * DAY).getUTCDay();
    if (wd !== s.weekday) continue;
    if (s.frequency === "biweekly" && (((n - anchor) % 14) + 14) % 14 !== 0) continue;
    return azNoon(new Date(n * DAY).toISOString().slice(0, 10));
  }
  return azNoon(new Date(start * DAY).toISOString().slice(0, 10));
}

/**
 * The payday a commission earned on a day goes out on, if it's finalized at `now` (David 2026-12-30): it has to be earned by the
 * cutoff, the Friday before payday, or it waits for the payday after. The cutoff day itself still counts.
 */
export function paydayFor(s: PaySchedule, cutoffDays: number, earnedAt: Date | null, now: Date = new Date()): Date {
  const earned = earnedAt ? new Date(azNoon(azDay(earnedAt)).getTime() + (cutoffDays - 1) * DAY) : now;
  return nextPayday(s, earned > now ? earned : now);
}

/** A true-up never goes out before the job's own commission: if that one missed a cutoff and is still unpaid, the true-up waits and goes with it. */
export const trueUpPayday = (payday: Date, base: { payDate: Date | null; paidAt: Date | null } | null): Date =>
  base?.payDate && !base.paidAt && base.payDate > payday ? base.payDate : payday;

export const scheduleText = (s: PaySchedule) => `${s.frequency === "biweekly" ? "every other" : "every"} ${WEEKDAYS[s.weekday]}`;

export const PAID_METHODS = ["Direct deposit", "Check", "ACH", "Payroll", "Cash", "Other"] as const;
