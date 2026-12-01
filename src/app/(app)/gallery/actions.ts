"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { DEFAULT_STYLES, canEditGalleryStyles, canManageGallery, galleryStyles, saveGalleryStyles, type GalleryStyle } from "@/lib/gallery";

async function manager() {
  const s = await getSession();
  if (!s || !canManageGallery(s.perms)) throw new Error("Only managers can change the gallery.");
  return s;
}

/** Pick a job's styles by hand, or null to go back to the ones found on its quote. */
export async function setJobStylesAction(jobId: string, styles: string[] | null) {
  const s = await manager();
  const known = new Set((await galleryStyles()).map((x) => x.key));
  await db.job.update({ where: { id: jobId }, data: styles ? { galleryStyles: styles.filter((k) => known.has(k)), galleryStylesManual: true } : { galleryStyles: [], galleryStylesManual: false } });
  await audit(s.user.id, "job", jobId, "gallery styles");
  revalidatePath("/gallery");
}

export async function setJobHiddenAction(jobId: string, hidden: boolean) {
  const s = await manager();
  await db.job.update({ where: { id: jobId }, data: { galleryHidden: hidden } });
  await audit(s.user.id, "job", jobId, hidden ? "gallery hide" : "gallery show");
  revalidatePath("/gallery");
}

export async function setCoverAction(jobId: string, photoId: string) {
  await manager();
  const p = await db.jobPhoto.findFirst({ where: { id: photoId, jobId }, select: { id: true } });
  if (!p) throw new Error("That photo isn't on this job.");
  await db.job.update({ where: { id: jobId }, data: { galleryCoverId: photoId } });
  revalidatePath("/gallery");
}

export async function setPhotoHiddenAction(photoId: string, hidden: boolean) {
  const s = await manager();
  await db.jobPhoto.update({ where: { id: photoId }, data: { galleryHidden: hidden } });
  await audit(s.user.id, "photo", photoId, hidden ? "gallery hide" : "gallery show");
  revalidatePath("/gallery");
}

/** Settings > Gallery: the style list. */
export async function saveGalleryStylesAction(f: FormData) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canEditGalleryStyles(s.perms)) redirect("/");
  const keys = f.getAll("key").map(String), labels = f.getAll("label").map(String), kw = f.getAll("keywords").map(String), remove = f.getAll("remove").map(String);
  const styles: GalleryStyle[] = [];
  keys.forEach((key, i) => {
    const label = (labels[i] ?? "").trim();
    if (!label || (key && remove.includes(key))) return;
    const k = key || label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || `s${Date.now().toString(36)}${i}`;
    if (styles.some((x) => x.key === k)) return;
    styles.push({ key: k, label, keywords: (kw[i] ?? "").trim() });
  });
  await saveGalleryStyles(styles.length ? styles : DEFAULT_STYLES, s.user.id);
  await audit(s.user.id, "setting", "gallery.styles", "update");
  revalidatePath("/settings/gallery"); revalidatePath("/gallery");
  redirect(`/settings/gallery?ok=${encodeURIComponent("Gallery styles saved.")}`);
}
