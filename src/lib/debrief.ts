/**
 * Which state a sales appointment's debrief is in, for the customer page's Debrief tab (David, 2026-12-22).
 * The debrief itself is a NoSaleReport (src/lib/no-sale.ts). No database here, so it can be tested on its own.
 */
export type DebriefState = "sold" | "no_sale" | "signed" | "waiting" | "unmarked";

/** The first day reps were asked for a debrief. Older appointments never had one, so they aren't called missing. */
export const DEBRIEF_SINCE = new Date("2026-12-05T00:00:00-07:00");

export function debriefState(
  a: { status: string; startAt: Date; endAt: Date; isTest: boolean; outcome: string | null; signed: boolean },
  now = new Date(),
): DebriefState | null {
  if (a.outcome) return a.outcome === "sold" ? "sold" : "no_sale";
  if (a.isTest || a.startAt < DEBRIEF_SINCE || a.startAt > now) return null;
  if (a.status !== "ran" && (a.endAt > now || !["scheduled", "confirmed"].includes(a.status))) return null;
  if (a.signed) return "signed";
  return a.status === "ran" ? "waiting" : "unmarked";
}
