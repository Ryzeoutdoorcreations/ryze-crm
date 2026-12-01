/** One piece (up to 4 MB) of a video being uploaded: ?i=<piece number>, the raw bytes as the body. Only the person uploading it. */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { CHUNK, putChunk } from "@/lib/photos";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const { id } = await params;
  const p = await db.jobPhoto.findUnique({ where: { id }, select: { id: true, blob: true, kind: true, chunks: true, sizeBytes: true, takenById: true } });
  if (!p || p.kind !== "video" || p.takenById !== s.user.id || p.chunks > 0) return Response.json({ error: "Video not found." }, { status: 404 });
  const i = Number(new URL(req.url).searchParams.get("i"));
  const pieces = Math.ceil((p.sizeBytes ?? 0) / CHUNK);
  if (!Number.isInteger(i) || i < 0 || i >= pieces) return Response.json({ error: "Bad piece number." }, { status: 400 });
  const buf = Buffer.from(await req.arrayBuffer());
  const expected = i === pieces - 1 ? (p.sizeBytes ?? 0) - i * CHUNK : CHUNK;
  if (buf.length !== expected) return Response.json({ error: "That piece didn't arrive whole. Try again." }, { status: 400 });
  try { await putChunk(p, i, buf); } catch (e) { console.error("video chunk", e); return Response.json({ error: "Couldn't save the video. Try again." }, { status: 500 }); }
  return Response.json({ ok: true });
}
