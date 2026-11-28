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

/** Stage, project manager and dates from the job page. */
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
