/** Commissions & sub pay: sort the lists by sales rep, or show just one rep (David, 2026-12-30). */

/** Remembers the choice for the day, so it survives switching tabs, Finalize and Mark paid. */
export const PAYOUT_REP_COOKIE = "ryze_payout_rep";
export const BY_REP = "by-rep";
export const NO_REP = "none";

type Rep = { id: string; name: string } | null;
type Row = { job: { rep: Rep } };
const idOf = (r: Row) => r.job.rep?.id ?? NO_REP;
const nameOf = (r: Row) => r.job.rep?.name ?? "No sales rep";

/** Reps with a job on the page, by name, with "No sales rep" last when any job has none. */
export function payoutReps(rows: Row[]) {
  const names = new Map(rows.map((r) => [idOf(r), nameOf(r)]));
  return [...names].map(([id, name]) => ({ id, name }))
    .sort((a, b) => Number(a.id === NO_REP) - Number(b.id === NO_REP) || a.name.localeCompare(b.name));
}

/** What the picker is set to: "" (newest job first), BY_REP, or one rep. A rep no longer on the page counts as "". */
export const payoutChoice = (saved: string | undefined, reps: { id: string }[]) =>
  saved === BY_REP || reps.some((r) => r.id === saved) ? saved! : "";

export const onlyRep = <T extends Row>(rows: T[], choice: string) => !choice || choice === BY_REP ? rows : rows.filter((r) => idOf(r) === choice);

/** The list in sections: one per rep when sorted by rep, else a single unnamed one. Jobs keep their order inside. */
export function repSections<T extends Row>(rows: T[], choice: string): { id: string; name: string | null; rows: T[] }[] {
  if (choice !== BY_REP) return rows.length ? [{ id: "all", name: null, rows }] : [];
  return payoutReps(rows).map((p) => ({ ...p, rows: rows.filter((r) => idOf(r) === p.id) }));
}
