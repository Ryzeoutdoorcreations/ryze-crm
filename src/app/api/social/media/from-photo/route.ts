/**
 * A video from the Gallery onto a Social calendar post. It isn't copied: the post points at the job's video.
 * (Gallery photos are re-made in the browser instead, so they can be cropped for Instagram's feed.)
 */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { canEditSocial } from "@/lib/social-rules";
import { canSeeGallery, photoInGallery } from "@/lib/gallery";
import { canManageGallery } from "@/lib/gallery-access";

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (!canEditSocial(s.perms) || !canSeeGallery(s.perms)) return Response.json({ error: "You can't add Gallery videos to posts." }, { status: 403 });
  const { photoId } = (await req.json().catch(() => ({}))) as { photoId?: string };
  const p = photoId ? await photoInGallery(photoId, canManageGallery(s.perms)) : null;
  if (!p || p.kind !== "video" || !p.chunks) return Response.json({ error: "That video isn't in the Gallery." }, { status: 404 });
  const full = await db.jobPhoto.findUnique({ where: { id: p.id }, select: { durationS: true } });
  const m = await db.socialMedia.create({ data: { kind: "video", mime: p.mime, sizeBytes: p.sizeBytes, chunks: p.chunks, blob: p.blob, durationS: full?.durationS ?? null,
    photoId: p.id, uploadedById: s.user.id }, select: { id: true } });
  return Response.json({ id: m.id, durationS: full?.durationS ?? null, sizeBytes: p.sizeBytes });
}
