/**
 * A customer or job photo (or video), for whoever can see it: the office, the customer's rep, or the job's own crew.
 * ?thumb=1 for the small copy, ?original=1 for the photo before markup, ?download=1 to save it.
 * Videos answer Range requests one stored piece at a time, which is how phones play them.
 */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { photoAccess } from "@/lib/photos";
import { servePhoto } from "@/lib/photo-serve";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Please sign in", { status: 401 });
  const { id } = await params;
  const p = await db.jobPhoto.findUnique({ where: { id }, select: { id: true, customerId: true, jobId: true, mime: true, blob: true, kind: true, chunks: true, sizeBytes: true, markedUp: true } });
  if (!p || !(await photoAccess(s, p))) return new Response("Not found", { status: 404 });
  return servePhoto(req, p, "private");
}

