/** A photo or video on a customer's photo page (/p/<token>): only ones the team picked, and only while the link is on. */
import { db } from "@/lib/db";
import { servePhoto } from "@/lib/photo-serve";
import { READY } from "@/lib/photos";

export async function GET(req: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const share = await db.photoShare.findUnique({ where: { token }, select: { customerId: true, revokedAt: true } });
  if (!share || share.revokedAt) return new Response("Not found", { status: 404 });
  const p = await db.jobPhoto.findFirst({ where: { id, customerId: share.customerId, shared: true, ...READY },
    select: { id: true, mime: true, blob: true, kind: true, chunks: true, sizeBytes: true, markedUp: true } });
  if (!p) return new Response("Not found", { status: 404 });
  return servePhoto(req, p, "private");
}
