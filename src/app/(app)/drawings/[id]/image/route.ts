/** The latest picture of a site drawing (made when it filled in a quote), for staff who can see the customer. */
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { db } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAccess("quotes");
  const { id } = await params;
  const d = await db.siteDrawing.findUnique({ where: { id }, select: { customerId: true, imageMime: true, imageData: true } });
  if (!d?.imageData || !d.imageMime) return new Response("Not found", { status: 404 });
  await assertCustomer(session, d.customerId);
  return new Response(new Uint8Array(d.imageData), { headers: { "Content-Type": d.imageMime, "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" } });
}
