"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { ownJob } from "@/lib/scope";
import { db } from "@/lib/db";
import { completeVisit, moveVisit, scheduleVisit, setVisitCrew, swapVisitCrew } from "@/lib/visits";
import { fieldCrewWhere } from "@/lib/crews";
import { autoSendUpdates } from "@/lib/customer-updates";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const refresh = (jobId?: string | null) => { revalidatePath("/production/calendar"); revalidatePath("/crew"); revalidatePath("/jobs"); if (jobId) revalidatePath(`/jobs/${jobId}`); };
const jobOf = async (visitId: string) => (await db.visit.findUnique({ where: { id: visitId }, select: { jobId: true } }))?.jobId ?? null;

/** Drag and drop on the production calendar. */
export async function moveVisitAction(visitId: string, toDay: string): Promise<{ error?: string }> {
  const session = await requireAccess("production", "edit");
  const jobId = await jobOf(visitId);
  if (jobId) await ownJob(session, jobId);
  try { await moveVisit(visitId, toDay, session.user.id); } catch (e) { return { error: (e as Error).message }; }
  if (jobId) await autoSendUpdates(jobId, session.user.id);
  refresh(jobId);
  return {};
}

export async function scheduleVisitAction(f: FormData) {
  const session = await requireAccess("production", "edit");
  const jobId = str(f, "jobId");
  await ownJob(session, jobId);
  try {
    await scheduleVisit({ jobId, day: str(f, "day"), time: str(f, "time"), days: Number(str(f, "days")) || 1, endTime: str(f, "endTime"),
      crewIds: f.getAll("crewIds").map(String).filter(Boolean), instructions: str(f, "instructions") }, session.user.id);
  } catch (e) {
    redirect(`/jobs/${jobId}?error=${encodeURIComponent((e as Error).message)}`);
  }
  await autoSendUpdates(jobId, session.user.id);
  refresh(jobId);
  redirect(`/jobs/${jobId}?ok=${encodeURIComponent("Visit booked. It's on the production calendar.")}`);
}

export async function completeVisitAction(f: FormData) {
  const session = await requireAccess("production", "edit");
  const id = str(f, "visitId");
  const jobId = await jobOf(id);
  if (jobId) await ownJob(session, jobId);
  await completeVisit(id, str(f, "done") === "1", session.user.id);
  refresh(jobId);
}

/** Assign / change the crew on a visit that's already booked (job page). */
export async function setVisitCrewAction(f: FormData) {
  const session = await requireAccess("production", "edit");
  const id = str(f, "visitId");
  const jobId = await jobOf(id);
  if (jobId) await ownJob(session, jobId);
  const crewIds = f.getAll("crewIds").map(String).filter(Boolean);
  try { await setVisitCrew(id, crewIds, session.user.id); } catch (e) { redirect(`/jobs/${jobId}?error=${encodeURIComponent((e as Error).message)}#visits`); }
  refresh(jobId);
  redirect(`/jobs/${jobId}?ok=${encodeURIComponent(crewIds.length ? "Crew saved. The visit shows in their column on the production calendar." : "Crew taken off the visit.")}#visits`);
}

/** Drag a visit card into another crew's column on the production calendar Day view. */
export async function moveVisitCrewAction(visitId: string, fromCrew: string, toCrew: string): Promise<{ error?: string }> {
  const session = await requireAccess("production", "edit");
  const jobId = await jobOf(visitId);
  if (jobId) await ownJob(session, jobId);
  const field = (await db.crewMember.findMany({ where: fieldCrewWhere, select: { id: true } })).map((c) => c.id);
  if (toCrew !== "none" && !field.includes(toCrew)) return { error: "That crew wasn't found." };
  try { await swapVisitCrew(visitId, fromCrew, toCrew, field, session.user.id); } catch (e) { return { error: (e as Error).message }; }
  refresh(jobId);
  return {};
}
