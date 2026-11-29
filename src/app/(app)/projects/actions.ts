"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { can } from "@/lib/permissions";
import { ownJob } from "@/lib/scope";
import { addPermit, updatePermit } from "@/lib/permits";
import { autoSendUpdates, sendUpdate, UPDATE_KINDS, type UpdateKind } from "@/lib/customer-updates";
import { addCheckIn, addPunchItem, jobAccess, setPunchItem, setStep, signOffJob, PHASES } from "@/lib/projects";

const MAX_PHOTO = 4_000_000;

function refresh(jobId: string) {
  revalidatePath(`/jobs/${jobId}`); revalidatePath("/crew"); revalidatePath("/projects"); revalidatePath("/production"); revalidatePath("/jobs");
}

/** Tick or untick a checklist step (office, or the crew for crew steps). */
export async function toggleStepAction(jobId: string, stepId: string, done: boolean): Promise<{ error?: string; moved?: string | null }> {
  const s = await getSession();
  if (!s) return { error: "Please sign in again." };
  try {
    const moved = await setStep(s, jobId, stepId, done);
    if (done) await autoSendUpdates(jobId, s.user.id);
    refresh(jobId);
    return { moved };
  } catch (e) { return { error: (e as Error).message }; }
}

/** Start a crew check-in; its photos are uploaded one at a time after (uploadJobPhotoAction with checkInId). */
export async function createCheckInAction(jobId: string, note: string): Promise<{ id?: string; error?: string }> {
  const s = await getSession();
  if (!s) return { error: "Please sign in again." };
  if (!note.trim()) return { error: "Write a quick note about today." };
  try {
    const id = await addCheckIn(s, jobId, note.trim().slice(0, 4000));
    refresh(jobId);
    return { id };
  } catch (e) { return { error: (e as Error).message }; }
}

/** One photo (already resized in the browser) plus its small copy for the grid. */
export async function uploadJobPhotoAction(f: FormData): Promise<{ error?: string }> {
  const s = await getSession();
  if (!s) return { error: "Please sign in again." };
  const jobId = String(f.get("jobId") ?? ""), checkInId = String(f.get("checkInId") ?? "") || null, punchItemId = String(f.get("punchItemId") ?? "") || null;
  const phase = punchItemId ? "punch" : String(f.get("phase") ?? "during");
  const photo = f.get("photo"), thumb = f.get("thumb");
  if (!(await jobAccess(s, jobId))) return { error: "You're not on this job." };
  if (!(photo instanceof File) || !photo.type.startsWith("image/")) return { error: "That isn't a photo." };
  if (photo.size > MAX_PHOTO) return { error: "That photo is too big." };
  if (!punchItemId && !(phase in PHASES)) return { error: "Pick Before, During or After." };
  if (punchItemId && !(await db.punchItem.findFirst({ where: { id: punchItemId, jobId } }))) return { error: "Punch item not found." };
  if (checkInId && !(await db.jobCheckIn.findFirst({ where: { id: checkInId, jobId, userId: s.user.id } }))) return { error: "Check-in not found." };
  const p = await db.jobPhoto.create({ data: { jobId, phase, checkInId, punchItemId, takenById: s.user.id, mime: photo.type, caption: String(f.get("caption") ?? "").trim().slice(0, 300) || null,
    data: Buffer.from(await photo.arrayBuffer()), thumb: thumb instanceof File && thumb.size < 400_000 ? Buffer.from(await thumb.arrayBuffer()) : null } });
  await audit(s.user.id, "job", jobId, "photo_add", { id: p.id, phase });
  refresh(jobId);
  return {};
}

/** Office, or whoever took it. */
export async function deleteJobPhotoAction(photoId: string): Promise<{ error?: string }> {
  const s = await getSession();
  if (!s) return { error: "Please sign in again." };
  const p = await db.jobPhoto.findUnique({ where: { id: photoId }, select: { jobId: true, takenById: true } });
  if (!p) return {};
  const who = await jobAccess(s, p.jobId);
  if (who !== "office" && !(who === "crew" && p.takenById === s.user.id)) return { error: "You can't delete this photo." };
  await db.jobPhoto.delete({ where: { id: photoId } });
  await audit(s.user.id, "job", p.jobId, "photo_delete", { id: photoId });
  refresh(p.jobId);
  return {};
}

/** Add a punch list item; its photos are uploaded after with uploadJobPhotoAction (punchItemId). */
export async function addPunchItemAction(jobId: string, text: string): Promise<{ id?: string; error?: string }> {
  const s = await getSession();
  if (!s) return { error: "Please sign in again." };
  if (!text.trim()) return { error: "Describe what needs fixing." };
  try {
    const id = await addPunchItem(s, jobId, text.trim());
    refresh(jobId);
    return { id };
  } catch (e) { return { error: (e as Error).message }; }
}

export async function setPunchItemAction(id: string, done: boolean | "delete"): Promise<{ error?: string }> {
  const s = await getSession();
  if (!s) return { error: "Please sign in again." };
  try {
    const jobId = await setPunchItem(s, id, done);
    if (jobId) refresh(jobId);
    return {};
  } catch (e) { return { error: (e as Error).message }; }
}

/** The customer's signature (PNG from the signature pad). */
export async function signOffAction(f: FormData): Promise<{ error?: string; moved?: string | null }> {
  const s = await getSession();
  if (!s) return { error: "Please sign in again." };
  const jobId = String(f.get("jobId") ?? ""), name = String(f.get("name") ?? "").trim().slice(0, 120), note = String(f.get("note") ?? "").trim().slice(0, 1000) || null;
  const sig = f.get("signature");
  if (!name) return { error: "Type the customer's name." };
  if (!(sig instanceof File) || sig.type !== "image/png" || sig.size < 500 || sig.size > 1_000_000) return { error: "Ask the customer to sign in the box." };
  try {
    const moved = await signOffJob(s, jobId, { name, note, png: Buffer.from(await sig.arrayBuffer()) });
    await autoSendUpdates(jobId, s.user.id);
    refresh(jobId);
    return { moved };
  } catch (e) { return { error: (e as Error).message }; }
}

// ───────────── Permits and HOA ─────────────

async function officeSession() {
  const s = await getSession();
  if (!s || !can(s.perms, "production", "edit")) return null;
  return s;
}

export async function addPermitAction(jobId: string, kind: string): Promise<{ error?: string }> {
  const s = await officeSession();
  if (!s) return { error: "You can't change permits." };
  await ownJob(s, jobId);
  await addPermit(s.user.id, jobId, kind);
  refresh(jobId);
  return {};
}

export async function savePermitAction(f: FormData): Promise<{ error?: string }> {
  const s = await officeSession();
  if (!s) return { error: "You can't change permits." };
  const id = String(f.get("id") ?? "");
  const p = await db.jobPermit.findUnique({ where: { id }, select: { jobId: true } });
  if (!p) return { error: "Not found." };
  await ownJob(s, p.jobId);
  const g = (k: string) => String(f.get(k) ?? "");
  await updatePermit(s.user.id, id, { status: g("status"), submittedAt: g("submittedAt"), approvedAt: g("approvedAt"), number: g("number"), notes: g("notes"), name: g("name") });
  const file = f.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > 4_500_000) return { error: "That file is too big (4 MB max). Saved everything else." };
    const ok = /^(image\/|application\/pdf$)/.test(file.type);
    if (!ok) return { error: "Attach a PDF or a photo. Saved everything else." };
    await db.jobPermitFile.create({ data: { permitId: id, name: file.name.slice(0, 200), mime: file.type, data: Buffer.from(await file.arrayBuffer()) } });
  }
  refresh(p.jobId);
  return {};
}

export async function deletePermitAction(id: string, fileId?: string): Promise<{ error?: string }> {
  const s = await officeSession();
  if (!s) return { error: "You can't change permits." };
  const p = await db.jobPermit.findUnique({ where: { id }, select: { jobId: true } });
  if (!p) return {};
  await ownJob(s, p.jobId);
  if (fileId) await db.jobPermitFile.deleteMany({ where: { id: fileId, permitId: id } });
  else await db.jobPermit.delete({ where: { id } });
  await audit(s.user.id, "job", p.jobId, fileId ? "permit_file_delete" : "permit_delete", { id, fileId });
  refresh(p.jobId);
  return {};
}

// ───────────── Customer updates ─────────────

/** The PM presses Send on a project update (text + email). */
export async function sendCustomerUpdateAction(jobId: string, kind: string, body: string): Promise<{ error?: string; ok?: string }> {
  const s = await officeSession();
  if (!s) return { error: "You can't send customer updates." };
  await ownJob(s, jobId);
  if (!(kind in UPDATE_KINDS)) return { error: "Unknown update." };
  if (!body.trim()) return { error: "Type the message." };
  const r = await sendUpdate(jobId, kind as UpdateKind, body.trim().slice(0, 1500), s.user.id);
  refresh(jobId); revalidatePath(`/customers`);
  if ("error" in r) return { error: r.error };
  return { ok: `Sent by ${r.sent.join(" and ")}.${r.skipped.length ? ` Not sent by ${r.skipped.join(", ")}.` : ""}` };
}
