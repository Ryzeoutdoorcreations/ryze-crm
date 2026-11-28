"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { ownJob } from "@/lib/scope";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { moveProject } from "@/lib/sales-flow";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const azDate = (v: string, time: string) => (v ? new Date(`${v}T${time}-07:00`) : null);

/** Project manager and dates from the job page (stage changes use moveJobStageAction). */
export async function updateJobAction(f: FormData) {
  const session = await requireAccess("production", "edit");
  const id = str(f, "jobId");
  await ownJob(session, id);
  const stageId = str(f, "stageId"), pm = str(f, "projectManagerId") || null;
  try {
    const job = await db.job.findUniqueOrThrow({ where: { id } });
    const data = { projectManagerId: pm, startAt: azDate(str(f, "startAt"), "07:00:00"), endAt: azDate(str(f, "endAt"), "17:00:00") };
    if (data.startAt && data.endAt && data.endAt < data.startAt) throw new Error("The end date is before the start date.");
    if (stageId && stageId !== job.stageId) await moveProject(id, stageId, { userId: session.user.id, reason: str(f, "reason") || undefined });
    await db.job.update({ where: { id }, data });
    await audit(session.user.id, "job", id, "update", { ...data, stageId });
  } catch (e) {
    redirect(`/jobs/${id}?error=${encodeURIComponent((e as Error).message)}`);
  }
  revalidatePath("/jobs"); revalidatePath(`/jobs/${id}`); revalidatePath("/production");
  redirect(`/jobs/${id}?ok=${encodeURIComponent("Job saved.")}`);
}

/** One-click stage change from the jobs list or the job page. */
export async function moveJobStageAction(jobId: string, stageId: string, reason?: string): Promise<{ error?: string }> {
  const session = await requireAccess("production", "edit");
  await ownJob(session, jobId);
  try {
    await moveProject(jobId, stageId, { userId: session.user.id, reason: reason?.trim() || undefined });
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath("/jobs"); revalidatePath(`/jobs/${jobId}`); revalidatePath("/production");
  return {};
}

/** A progress note on a job (shown on the job page, and in the client's activity). */
export async function addJobNoteAction(f: FormData) {
  const session = await requireAccess("production", "edit");
  const id = str(f, "jobId"), body = str(f, "body");
  await ownJob(session, id);
  if (body) {
    const job = await db.job.findUniqueOrThrow({ where: { id }, select: { customerId: true } });
    const a = await db.activity.create({ data: { type: "job_note", body, jobId: id, customerId: job.customerId, userId: session.user.id } });
    await audit(session.user.id, "activity", a.id, "create", { jobId: id });
  }
  revalidatePath(`/jobs/${id}`); revalidatePath(`/customers/${(await db.job.findUnique({ where: { id }, select: { customerId: true } }))?.customerId}`);
}
