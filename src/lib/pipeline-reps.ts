/** The Sales pipeline's rep picker and By rep view (David, 2026-12-27). */

/** Stands in for "no rep on the deal" in the address (?rep=none) and the picker. */
export const NO_REP = "none";

export type RepStageTotal = { stageId: string; ownerId: string | null; count: number; value: number };

/** Reps with deals on the board, by name, with Unassigned last when any deal has no rep. */
export function repsOnBoard(owners: { id: string; name: string }[], totals: RepStageTotal[]) {
  const reps = [...owners].sort((a, b) => a.name.localeCompare(b.name));
  return totals.some((t) => !t.ownerId) ? [...reps, { id: NO_REP, name: "Unassigned" }] : reps;
}

/** Deal count and dollars in these stages, for one rep (a user id or NO_REP) or everyone (""). */
export function sumTotals(totals: RepStageTotal[], who: string, stageIds: string[]) {
  return totals.filter((t) => stageIds.includes(t.stageId) && (!who || (t.ownerId ?? NO_REP) === who))
    .reduce((sum, t) => ({ count: sum.count + t.count, value: sum.value + t.value }), { count: 0, value: 0 });
}
