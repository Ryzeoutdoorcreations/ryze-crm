/**
 * Add a photo (already resized in the browser, with its small grid copy), or start a video upload.
 * Photos are sent one per request so each stays under the 6 MB request limit; videos then send their pieces to
 * /api/photos/<id>/chunk and finish with /api/photos/<id>/finish.
 */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { CHUNK, MAX_VIDEO, blobsReady, isTag, savePhoto, uploadTarget } from "@/lib/photos";
import { canManageGallery } from "@/lib/gallery-access";

const MAX_PHOTO = 4_000_000;
const num = (v: FormDataEntryValue | null) => { const n = Number(v); return v !== null && v !== "" && Number.isFinite(n) ? n : null; };

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const f = await req.formData();
  const str = (k: string) => String(f.get(k) ?? "").trim() || null;
  try {
    const where = await galleryTarget(s, str("gallery") === "1" ? str("jobId") : null) ?? await uploadTarget(s, { customerId: str("customerId"), jobId: str("jobId") });
    const punchItemId = str("punchItemId"), checkInId = str("checkInId");
    const tag = punchItemId ? "punch" : str("tag") ?? (where.jobId ? "during" : "site_survey");
    if (!punchItemId && !isTag(tag)) throw new Error("Pick a tag for the photo.");
    if (punchItemId && !(await db.punchItem.findFirst({ where: { id: punchItemId, jobId: where.jobId ?? "-" } }))) throw new Error("Punch item not found.");
    if (checkInId && !(await db.jobCheckIn.findFirst({ where: { id: checkInId, jobId: where.jobId ?? "-", userId: s.user.id } }))) throw new Error("Check-in not found.");
    const requirementId = str("requirementId");
    if (requirementId && !(await db.photoRequirement.findUnique({ where: { id: requirementId } }))) throw new Error("That required photo was removed. Pick another.");
    const lat = num(f.get("lat")), lng = num(f.get("lng"));
    const ms = num(f.get("takenAt"));
    const takenAt = ms && ms > 1_500_000_000_000 && ms < Date.now() + 86_400_000 ? new Date(ms) : new Date();
    const thumb = f.get("thumb");
    const thumbBuf = thumb instanceof File && thumb.size > 0 && thumb.size < 400_000 ? Buffer.from(await thumb.arrayBuffer()) : null;
    const base = { ...where, phase: tag, requirementId, checkInId, punchItemId, takenById: s.user.id, takenAt,
      caption: (str("caption") ?? "").slice(0, 300) || null,
      lat: lat !== null && Math.abs(lat) <= 90 ? lat : null, lng: lng !== null && Math.abs(lng) <= 180 ? lng : null, accuracyM: num(f.get("accuracy")) };

    if (str("kind") === "video") {
      const size = num(f.get("size")) ?? 0, mime = str("mime") ?? "video/mp4";
      if (!/^video\//.test(mime)) throw new Error("That isn't a video.");
      if (size <= 0 || size > MAX_VIDEO) throw new Error(`Videos can be up to ${MAX_VIDEO / 1024 / 1024} MB. Trim it or record a shorter one.`);
      const blob = await blobsReady();
      const p = await db.jobPhoto.create({ data: { ...base, kind: "video", mime, sizeBytes: size, durationS: num(f.get("duration")), blob, thumb: thumbBuf }, select: { id: true } });
      return Response.json({ id: p.id, chunk: CHUNK });
    }

    const photo = f.get("photo");
    if (!(photo instanceof File) || !photo.type.startsWith("image/")) throw new Error("That isn't a photo.");
    if (photo.size > MAX_PHOTO) throw new Error("That photo is too big.");
    const id = await savePhoto({ ...base, mime: photo.type }, Buffer.from(await photo.arrayBuffer()), thumbBuf);
    await audit(s.user.id, "customer", where.customerId, "photo_add", { id, tag, jobId: where.jobId });
    return Response.json({ id });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}

/**
 * Gallery managers (incl. the Marketing Manager, who may not have customer access) adding photos to a finished project
 * from the Gallery (David 2026-12-09). Only to a job that's in the gallery's reach, and only as After photos.
 */
async function galleryTarget(s: NonNullable<Awaited<ReturnType<typeof getSession>>>, jobId: string | null) {
  if (!jobId || !canManageGallery(s.perms)) return null;
  const job = await db.job.findUnique({ where: { id: jobId }, select: { customerId: true } });
  if (!job) throw new Error("Job not found.");
  return { customerId: job.customerId, jobId };
}
