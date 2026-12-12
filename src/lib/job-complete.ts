/**
 * "Job complete" on the crew's My jobs: one button that checks the After photos and punch list, ticks the walkthrough
 * step (which moves the job to Completed/Payment Pending), marks the crew's visits done and tells the PM.
 */
import { db } from "./db";
import { audit } from "./audit";
import { activeSteps, jobAccess, setStep } from "./projects";
import { missingAfterPhotos } from "./photos";
import { completeVisit } from "./visits";
import { notify } from "./notifications";
import { openChangeOrderWork } from "./change-orders";
import { azMidnight, addDays, ymd } from "./day-map";
import type { getSession } from "./auth";

type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;

/** What still stands between the crew and "Job complete". */
export async function completeBlockers(jobId: string) {
  const [missing, openPunch, cos] = await Promise.all([missingAfterPhotos(jobId), db.punchItem.count({ where: { jobId, doneAt: null } }), openChangeOrderWork(jobId)]);
  return { missing, openPunch, openChangeOrders: cos.map((c) => c.number) };
}

export async function completeJob(s: Session, jobId: string) {
  if (!(await jobAccess(s, jobId))) throw new Error("You're not on this job.");
  const { missing, openPunch, openChangeOrders } = await completeBlockers(jobId);
  if (missing.length) throw new Error(`Add the After photos first: ${missing.join(", ")}.`);
  if (openPunch) throw new Error(`Finish the punch list first (${openPunch} item${openPunch === 1 ? "" : "s"} still open).`);
  if (openChangeOrders.length) throw new Error(`Do the change order work first and tick it done (${openChangeOrders.map((n) => `#${n}`).join(", ")}).`);

  // 1. The walkthrough step (moves the job to Completed/Payment Pending).
  const walk = (await activeSteps()).find((x) => x.kind === "photos");
  let moved: string | null = null;
  if (walk && !(await db.jobChecklistItem.findUnique({ where: { jobId_stepId: { jobId, stepId: walk.id } } }))) moved = await setStep(s, jobId, walk.id, true);

  // 2. This crew's visits on the job, up to today, are done.
  const crewId = s.user.crewMember?.id;
  const visits = await db.visit.findMany({ where: { jobId, completedAt: null, startAt: { lt: azMidnight(addDays(ymd(new Date()), 1)) },
    ...(crewId ? { assignments: { some: { crewMemberId: crewId } } } : {}) }, select: { id: true } });
  for (const v of visits) await completeVisit(v.id, true, s.user.id);

  // 3. Timeline note and a phone notification for the PM.
  const job = await db.job.findUniqueOrThrow({ where: { id: jobId }, select: { number: true, customerId: true, projectManagerId: true, customer: { select: { displayName: true } } } });
  const signed = !!(await db.jobSignOff.findFirst({ where: { jobId }, select: { id: true } }));
  await db.activity.create({ data: { type: "job_note", jobId, customerId: job.customerId, userId: s.user.id,
    body: `🏁 ${s.user.name} marked the job complete${signed ? " (customer signed off)" : " (no customer signature)"}` } });
  await audit(s.user.id, "job", jobId, "crew_complete", { signed, visits: visits.length });
  const pms = job.projectManagerId ? [job.projectManagerId]
    : (await db.user.findMany({ where: { active: true, deletedAt: null, role: { key: "production_manager" } }, select: { id: true } })).map((u) => u.id);
  await notify(pms.filter((id) => id !== s.user.id), "job_complete", { title: "Job complete 🏁",
    body: `${s.user.name} finished ${job.customer.displayName} (#${job.number}). ${signed ? "Customer signed off. " : ""}Ready for final payment.`,
    url: `/jobs/${jobId}`, tag: `job-complete-${jobId}` }, { alert: "job_complete", actorId: s.user.id }).catch((e) => console.error("job complete push", e));
  return { moved, signed };
}
