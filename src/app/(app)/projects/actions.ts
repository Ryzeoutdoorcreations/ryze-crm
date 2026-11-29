"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { addCheckIn, jobAccess, setStep, PHASES } from "@/lib/projects";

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
  const jobId = String(f.get("jobId") ?? ""), phase = String(f.get("phase") ?? "during"), checkInId = String(f.get("checkInId") ?? "") || null;
  const photo = f.get("photo"), thumb = f.get("thumb");
  if (!(await jobAccess(s, jobId))) return { error: "You're not on this job." };
  if (!(photo instanceof File) || !photo.type.startsWith("image/")) return { error: "That isn't a photo." };
  if (photo.size > MAX_PHOTO) return { error: "That photo is too big." };
  if (!(phase in PHASES)) return { error: "Pick Before, During or After." };
  if (checkInId && !(await db.jobCheckIn.findFirst({ where: { id: checkInId, jobId, userId: s.user.id } }))) return { error: "Check-in not found." };
  const p = await db.jobPhoto.create({ data: { jobId, phase, checkInId, takenById: s.user.id, mime: photo.type, caption: String(f.get("caption") ?? "").trim().slice(0, 300) || null,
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
