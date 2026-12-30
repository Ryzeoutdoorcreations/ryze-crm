import "server-only";
/** The targets in force in a month (David 2026-12-30: targets are set by month). Every reader goes through here. */
import { db } from "../db";
import { azMonth, targetsForMonth, type TargetRow } from "./core";

export async function loadTargets(month: string, key?: string): Promise<TargetRow[]> {
  const [base, months] = await Promise.all([
    db.companyTarget.findMany({ where: { key }, select: { key: true, userId: true, value: true } }),
    db.monthTarget.findMany({ where: { key, month: { lte: month } }, select: { month: true, key: true, userId: true, value: true } }),
  ]);
  return targetsForMonth(base, months, month);
}

/** One company-wide target for the month `now` falls in, or null when there is none. */
export async function companyTargetFor(key: string, now: Date) {
  return (await loadTargets(azMonth(now), key)).find((t) => t.userId === "")?.value ?? null;
}
