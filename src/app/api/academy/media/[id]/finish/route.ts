/** All the pieces of an Academy video or file are in. */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { CHUNK, getChunk } from "@/lib/academy-media";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const { id } = await params;
  const m = await db.academyMedia.findUnique({ where: { id }, select: { id: true, blob: true, kind: true, sizeBytes: true, uploadedById: true } });
  if (!m || m.kind === "photo" || m.uploadedById !== s.user.id) return Response.json({ error: "Upload not found." }, { status: 404 });
  const pieces = Math.ceil((m.sizeBytes ?? 0) / CHUNK);
  if (!pieces || !(await getChunk(m, pieces - 1))) return Response.json({ error: "It didn't finish uploading. Try again." }, { status: 400 });
  await db.academyMedia.update({ where: { id }, data: { chunks: pieces } });
  return Response.json({ ok: true });
}
