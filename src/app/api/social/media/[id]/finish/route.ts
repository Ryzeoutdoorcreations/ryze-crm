/** All the pieces of a Social calendar video are in. */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { CHUNK, getSocialChunk, SOCIAL_MEDIA_SELECT } from "@/lib/social-media";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const { id } = await params;
  const m = await db.socialMedia.findUnique({ where: { id }, select: { ...SOCIAL_MEDIA_SELECT, uploadedById: true } });
  if (!m || m.kind !== "video" || m.photoId || m.uploadedById !== s.user.id) return Response.json({ error: "Video not found." }, { status: 404 });
  const pieces = Math.ceil((m.sizeBytes ?? 0) / CHUNK);
  if (!pieces || !(await getSocialChunk(m, pieces - 1))) return Response.json({ error: "The video didn't finish uploading. Try again." }, { status: 400 });
  await db.socialMedia.update({ where: { id }, data: { chunks: pieces } });
  return Response.json({ ok: true });
}
