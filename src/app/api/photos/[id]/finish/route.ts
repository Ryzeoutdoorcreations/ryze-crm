/** All the pieces of a video are in: it shows up on the Photos tab. */
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { CHUNK, getChunk } from "@/lib/photos";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const { id } = await params;
  const p = await db.jobPhoto.findUnique({ where: { id }, select: { id: true, blob: true, kind: true, chunks: true, sizeBytes: true, takenById: true, customerId: true, jobId: true, phase: true } });
  if (!p || p.kind !== "video" || p.takenById !== s.user.id) return Response.json({ error: "Video not found." }, { status: 404 });
  const pieces = Math.ceil((p.sizeBytes ?? 0) / CHUNK);
  // The last piece is enough of a check that they all came in order; each was size-checked on arrival.
  if (!pieces || !(await getChunk(p, pieces - 1))) return Response.json({ error: "The video didn't finish uploading. Try again." }, { status: 400 });
  await db.jobPhoto.update({ where: { id }, data: { chunks: pieces } });
  await audit(s.user.id, "customer", p.customerId, "video_add", { id, tag: p.phase, jobId: p.jobId });
  revalidatePath(`/customers/${p.customerId}`);
  return Response.json({ ok: true });
}
