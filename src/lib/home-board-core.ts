/**
 * Home page scoreboard: who sees which one, and its periods (David 2026-12-22). No database here.
 * - Owner, Super Admin, Admin and Production Manager: the company scoreboard.
 * - Sales Reps: their own revenue with the company's under it, their close rate, and how many leads they ran.
 * - Everyone else: no numbers, just their day and their tiles.
 */
import { addDays, azMidnight, ymd } from "./az-days";

export type BoardKind = "company" | "rep";
export type BoardPeriod = "day" | "month" | "year";
export const BOARD_PERIODS: Record<BoardPeriod, { tab: string; words: string }> = {
  day: { tab: "Day", words: "today" }, month: { tab: "Month", words: "this month" }, year: { tab: "Year", words: "this year" },
};
export const isBoardPeriod = (v: unknown): v is BoardPeriod => typeof v === "string" && Object.hasOwn(BOARD_PERIODS, v);

type RoleRef = { key: string; name: string };
/** Super Admin is a role made in Settings › Roles, so it's matched by name (like discount-ladder.ts). */
const named = (role: RoleRef, name: RegExp) => name.test(role.name.trim());
const topRole = (role: RoleRef) => ["owner", "super_admin", "general_manager"].includes(role.key) || named(role, /^super[\s_-]*admin$/i);

export function boardFor(role: RoleRef): BoardKind | null {
  if (topRole(role) || role.key === "production_manager" || named(role, /^production[\s_-]*manager$/i)) return "company";
  return role.key === "sales_rep" ? "rep" : null;
}
/** The monthly sales goal is set by the Owner, Super Admins and Admins. */
export const canSetGoal = (role: RoleRef) => topRole(role);

type Span = { gte: Date; lt: Date };
/** The period so far, and the same stretch of the one before it to compare with (none for the year: RyzeOS started late 2026). */
export function boardSpans(p: BoardPeriod, now = new Date()): { span: Span; prev: Span | null; vs: string } {
  const today = ymd(now);
  const from = azMidnight(p === "day" ? today : p === "month" ? `${today.slice(0, 7)}-01` : `${today.slice(0, 4)}-01-01`);
  const span = { gte: from, lt: now };
  if (p === "year") return { span, prev: null, vs: "" };
  const lastDay = addDays(ymd(from), -1);
  const prevFrom = azMidnight(p === "day" ? lastDay : `${lastDay.slice(0, 7)}-01`);
  // Never past the end of the earlier period (the 31st compared with a 30-day month).
  const prevTo = new Date(Math.min(prevFrom.getTime() + now.getTime() - from.getTime(), from.getTime()));
  return { span, prev: { gte: prevFrom, lt: prevTo }, vs: p === "day" ? "this time yesterday" : "this time last month" };
}

export type Note = { text: string; tone: "good" | "bad" | "plain" } | null;
/** "Up 12% from this time last month" (nothing to compare with = no note). */
export function changeNote(now: number, before: number | null, vs: string): Note {
  if (!before || before < 0) return null;
  const d = Math.round(((now - before) / before) * 100);
  return d === 0 ? { text: `Same as ${vs}`, tone: "plain" } : { text: `${d > 0 ? "Up" : "Down"} ${Math.abs(d)}% from ${vs}`, tone: d > 0 ? "good" : "bad" };
}
/** Close rates compare in points; null = no appointments ran, so there's no rate. */
export function pointsNote(now: number | null, before: number | null, vs: string): Note {
  if (now === null || before === null) return null;
  const d = Math.round(now) - Math.round(before);
  return d === 0 ? { text: `Same as ${vs}`, tone: "plain" } : { text: `${d > 0 ? "Up" : "Down"} ${Math.abs(d)} point${Math.abs(d) === 1 ? "" : "s"} from ${vs}`, tone: d > 0 ? "good" : "bad" };
}
export const rate = (sales: number, sits: number) => (sits ? (sales / sits) * 100 : null);

/**
 * My day: what's next (or going on now), the rest of the day, and what's already behind them. Items without a time
 * (all day, "any time" to-dos) and overdue to-dos stay in the rest of the day, first.
 */
export function splitDay<T extends { startAt: Date; endAt: Date; timed: boolean; done: boolean; overdue?: boolean }>(items: T[], now = new Date()) {
  const clock = (x: T) => Number(x.timed && !x.overdue);
  const sorted = [...items].sort((a, b) => clock(a) - clock(b) || a.startAt.getTime() - b.startAt.getTime());
  const over = (x: T) => x.done || (x.timed && x.endAt <= now);
  const next = sorted.find((x) => clock(x) && !over(x)) ?? null;
  return { next, rest: sorted.filter((x) => x !== next && !over(x)), earlier: sorted.filter(over) };
}
