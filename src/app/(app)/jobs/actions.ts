"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { ownJob } from "@/lib/scope";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { moveProject } from "@/lib/sales-flow";
import { canDeleteJob } from "@/lib/permissions";
import { deleteJob, jobDeleteSummary, mayDeleteJob } from "@/lib/job-delete";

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

const money = (v: string) => Math.round(Number(v.replace(/[$,\s]/g, "")) * 100) / 100;

/** A deduction from the job page: off the rep's commission or the sub's pay. */
export async function addAdjustmentAction(f: FormData) {
  const session = await requireAccess("production", "edit");
  const jobId = str(f, "jobId");
  await ownJob(session, jobId);
  const chargeTo = str(f, "chargeTo"), amount = money(str(f, "amount")), reason = str(f, "reason") || str(f, "item");
  const qty = str(f, "quantity") ? money(str(f, "quantity")) : null;
  const back = (msg: string, ok = false) => redirect(`/jobs/${jobId}?${ok ? "adjok" : "adjerror"}=${encodeURIComponent(msg)}#deductions`);
  if (chargeTo !== "rep" && chargeTo !== "sub") back("Pick who pays for it: the rep or the sub.");
  if (!(amount > 0)) back("Enter the deduction amount.");
  if (!reason) back("Say what happened, e.g. Turf short 40 sq ft.");
  const repId = chargeTo === "rep" ? str(f, "repId") || null : null, crewMemberId = chargeTo === "sub" ? str(f, "crewMemberId") || null : null;
  if (chargeTo === "rep" && !repId) back("This job has no sales rep on its deal, so there's no commission to take it from.");
  if (chargeTo === "sub" && !crewMemberId) back("Pick the crew that pays for it.");
  const a = await db.jobAdjustment.create({ data: { jobId, chargeTo, repId, crewMemberId, item: str(f, "item") || null, quantity: qty, unit: str(f, "unit") || null,
    amount, reason, createdById: session.user.id } });
  await audit(session.user.id, "jobAdjustment", a.id, "create", { jobId, chargeTo, amount });
  revalidatePath(`/jobs/${jobId}`);
  back("Deduction saved.", true);
}

/** Take back a deduction entered by mistake (kept on the list, crossed out). */
export async function voidAdjustmentAction(f: FormData) {
  const session = await requireAccess("production", "edit");
  const id = str(f, "id");
  const a = await db.jobAdjustment.findUniqueOrThrow({ where: { id } });
  await ownJob(session, a.jobId);
  await db.jobAdjustment.update({ where: { id }, data: { status: a.status === "void" ? "open" : "void", voidedById: a.status === "void" ? null : session.user.id } });
  await audit(session.user.id, "jobAdjustment", id, a.status === "void" ? "restore" : "void", {});
  revalidatePath(`/jobs/${a.jobId}`);
  redirect(`/jobs/${a.jobId}#deductions`);
}

/** "Items ordered" on a job in To Order (BBQ islands, pergolas…): back into the normal flow. */
export async function itemsOrderedAction(f: FormData) {
  const session = await requireAccess("production", "edit");
  const id = str(f, "jobId");
  await ownJob(session, id);
  let msg = "";
  try {
    const { finishOrdering } = await import("@/lib/order-ahead");
    msg = `Marked as ordered. Moved to ${await finishOrdering(id, session.user.id, str(f, "note").slice(0, 300))}.`;
  } catch (e) {
    redirect(`/jobs/${id}?error=${encodeURIComponent((e as Error).message)}`);
  }
  revalidatePath("/jobs"); revalidatePath(`/jobs/${id}`); revalidatePath("/production"); revalidatePath("/projects");
  redirect(`/jobs/${id}?ok=${encodeURIComponent(msg)}`);
}

/**
 * Deletes a job for good (David, 2026-12-02). Owner and Admin: any job. Sales Rep: their own customers' jobs, before any
 * money moved. The person gives a reason and types the job number; a full copy goes to the audit log.
 */
export async function deleteJobAction(f: FormData) {
  const session = await requireAccess("customers");
  const id = str(f, "jobId");
  const page = `/jobs/${id}/delete`;
  const fail = (m: string) => redirect(`${page}?error=${encodeURIComponent(m)}`);
  if (!canDeleteJob(session.user.role.key)) fail("Only owners, admins and sales reps can delete jobs.");
  await ownJob(session, id);
  const s = await jobDeleteSummary(id);
  if (!s) redirect("/customers");
  const may = mayDeleteJob(session.user.role.key, s);
  if (!may.ok) fail(may.why);
  if (str(f, "confirm").replace(/^#/, "") !== String(s.job.number)) fail(`Type ${s.job.number} in the box to confirm.`);
  let done: { customerId: string; number: number };
  try { done = await deleteJob(id, str(f, "reason"), session.user.id); } catch (e) { return fail((e as Error).message); }
  for (const p of ["/jobs", "/production", "/projects", "/invoices", "/schedule", "/calendar", "/customers"]) revalidatePath(p, "layout");
  redirect(`/customers/${done!.customerId}?deleted=job&n=${done!.number}`);
}
