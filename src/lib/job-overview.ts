/** The Jobs overview tiles: which jobs are ending soon, late, need invoicing, need action, or aren't scheduled. */
import type { Prisma } from "@prisma/client";
import { db } from "./db";

export const JOB_OVERVIEW = [
  ["ending_soon", "Ending within 30 days", "Active jobs with an end date in the next 30 days"],
  ["late", "Late", "A visit's date has passed and it isn't marked complete"],
  ["requires_invoicing", "Requires invoicing", "Work is done (or the job is closed) but not all of the job value is invoiced"],
  ["action_required", "Action required", "Every visit is complete but the job is still open: close it or add visits"],
  ["unscheduled", "Unscheduled", "Active jobs with no visit on the calendar"],
] as const;
export type JobOverviewKey = (typeof JOB_OVERVIEW)[number][0];

const DAY = 86_400_000;

/** Job ids for each overview tile, within the given scope. One query; there are only a few hundred jobs. */
export async function jobOverview(scope: Prisma.JobWhereInput) {
  const now = new Date();
  // Midnight today in Arizona (always UTC-7), so a visit earlier today isn't "late" yet.
  const today = new Date(`${now.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" })}T00:00:00-07:00`);
  const jobs = await db.job.findMany({ where: scope, select: {
    id: true, jobberId: true, jobberStatus: true, contractValue: true, endAt: true, completedAt: true, stage: { select: { isWon: true, isLost: true } },
    visits: { select: { startAt: true, completedAt: true } },
    invoices: { where: { status: { not: "void" } }, select: { total: true } } } });
  const out = Object.fromEntries(JOB_OVERVIEW.map(([k]) => [k, [] as string[]])) as Record<JobOverviewKey, string[]>;
  for (const j of jobs) {
    if (j.stage?.isLost) continue;
    const active = !j.stage?.isWon;
    const open = j.visits.filter((v) => !v.completedAt);
    const allDone = j.visits.length > 0 && open.length === 0;
    const toBill = Number(j.contractValue) - j.invoices.reduce((s, i) => s + Number(i.total), 0);
    if (active && j.endAt && j.endAt >= now && j.endAt.getTime() <= now.getTime() + 30 * DAY) out.ending_soon.push(j.id);
    if (active && open.some((v) => v.startAt && v.startAt < today)) out.late.push(j.id);
    // Jobber's export doesn't say which job an invoice belongs to, so imported jobs with no linked invoice keep Jobber's flag.
    const unlinkedImport = j.jobberId && !j.invoices.length;
    if (unlinkedImport ? j.jobberStatus === "requires_invoicing" : toBill > 0.01 && (allDone || j.completedAt || !active)) out.requires_invoicing.push(j.id);
    if (active && allDone) out.action_required.push(j.id);
    if (active && !open.some((v) => v.startAt)) { if (!allDone) out.unscheduled.push(j.id); }
  }
  return out;
}
