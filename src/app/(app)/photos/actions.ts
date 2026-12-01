"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { customerPhotoAccess, deleteParts, isTag, newShareToken, photoAccess } from "@/lib/photos";

function refresh(customerId: string, jobId: string | null) {
  revalidatePath(`/customers/${customerId}`);
  if (jobId) { revalidatePath(`/jobs/${jobId}`); revalidatePath("/crew"); revalidatePath("/projects"); }
}

/** Change a photo's tag, required-photo slot, note, job, or whether the customer sees it on their photo page. */
export async function updatePhotoAction(id: string, patch: { tag?: string; requirementId?: string | null; caption?: string; jobId?: string | null; shared?: boolean }): Promise<{ error?: string }> {
  const s = await getSession();
  if (!s) return { error: "Please sign in again." };
  const p = await db.jobPhoto.findUnique({ where: { id }, select: { customerId: true, jobId: true, takenById: true } });
  if (!p) return { error: "Photo not found." };
  const who = await photoAccess(s, p);
  const mine = p.takenById === s.user.id;
  if (!(who === "manage" || (who === "add" && (mine || patch.shared === undefined)))) return { error: "You can't change this photo." };
  if (patch.shared !== undefined && who !== "manage" && !(await customerPhotoAccess(s, p.customerId))) return { error: "The office picks which photos the customer sees." };
  const data: Record<string, unknown> = {};
  if (patch.tag !== undefined) { if (!isTag(patch.tag)) return { error: "Pick a tag." }; data.phase = patch.tag; }
  if (patch.requirementId !== undefined) {
    if (patch.requirementId && !(await db.photoRequirement.findUnique({ where: { id: patch.requirementId } }))) return { error: "That required photo was removed." };
    data.requirementId = patch.requirementId || null;
  }
  if (patch.caption !== undefined) data.caption = patch.caption.trim().slice(0, 300) || null;
  if (patch.jobId !== undefined) {
    if (patch.jobId && !(await db.job.findFirst({ where: { id: patch.jobId, customerId: p.customerId } }))) return { error: "Job not found." };
    if (who !== "manage" && !(await customerPhotoAccess(s, p.customerId))) return { error: "You can't move this photo." };
    data.jobId = patch.jobId || null;
  }
  if (patch.shared !== undefined) data.shared = patch.shared;
  await db.jobPhoto.update({ where: { id }, data });
  await audit(s.user.id, "customer", p.customerId, "photo_update", { id, ...patch });
  refresh(p.customerId, p.jobId);
  return {};
}

/** The office deletes any photo; everyone else only their own. */
export async function deletePhotoAction(id: string): Promise<{ error?: string }> {
  const s = await getSession();
  if (!s) return { error: "Please sign in again." };
  const p = await db.jobPhoto.findUnique({ where: { id }, select: { customerId: true, jobId: true, takenById: true, chunks: true, phase: true } });
  if (!p) return {};
  const who = await photoAccess(s, p);
  if (!(who === "manage" || (who === "add" && p.takenById === s.user.id))) return { error: "You can't delete this photo." };
  await db.jobPhoto.delete({ where: { id } });
  await deleteParts(id, p.chunks);
  await audit(s.user.id, "customer", p.customerId, "photo_delete", { id, tag: p.phase, jobId: p.jobId });
  refresh(p.customerId, p.jobId);
  return {};
}

/** Turn the customer's photo page link on (makes it the first time) or off. */
export async function photoShareAction(customerId: string, on: boolean): Promise<{ error?: string; token?: string }> {
  const s = await getSession();
  if (!s) return { error: "Please sign in again." };
  const who = await customerPhotoAccess(s, customerId);
  if (who !== "manage" && who !== "add") return { error: "You can't share this customer's photos." };
  const cur = await db.photoShare.findUnique({ where: { customerId } });
  let token = cur?.token;
  if (on) {
    if (!cur) token = (await db.photoShare.create({ data: { customerId, token: newShareToken(), createdById: s.user.id } })).token;
    else if (cur.revokedAt) await db.photoShare.update({ where: { customerId }, data: { revokedAt: null } });
  } else if (cur) await db.photoShare.update({ where: { customerId }, data: { revokedAt: new Date() } });
  await audit(s.user.id, "customer", customerId, on ? "photo_share_on" : "photo_share_off");
  revalidatePath(`/customers/${customerId}`);
  return { token };
}
