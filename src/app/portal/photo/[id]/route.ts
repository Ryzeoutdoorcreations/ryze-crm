/** A photo or video on the signed-in customer's portal: only their own, and the rep's site survey photos plus ones the team picked to share, and the photos they sent with a service request. */
import { db } from "@/lib/db";
import { servePhoto } from "@/lib/photo-serve";
import { READY } from "@/lib/photos";
import { portalCustomerId } from "@/lib/portal";
import { PORTAL_PHOTOS } from "@/lib/portal-view";
import { CLIENT_PHOTOS } from "@/lib/warranty-photos";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const customerId = await portalCustomerId();
  if (!customerId) return new Response("Not found", { status: 404 });
  const p = await db.jobPhoto.findFirst({ where: { id, customerId, AND: [{ OR: [PORTAL_PHOTOS, CLIENT_PHOTOS] }, READY] },
    select: { id: true, mime: true, blob: true, kind: true, chunks: true, sizeBytes: true, markedUp: true } });
  if (!p) return new Response("Not found", { status: 404 });
  return servePhoto(req, p, "private");
}
