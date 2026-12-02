/** A price book photo, served only to a change order that uses that product. */
import { db } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const used = await db.changeOrderLine.count({ where: { productId: id, changeOrder: { publicToken: token } } });
  if (!used) return new Response("Not found", { status: 404 });
  const p = await db.product.findUnique({ where: { id }, select: { imageMime: true, imageData: true } });
  if (!p?.imageData || !p.imageMime) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(p.imageData), { headers: { "Content-Type": p.imageMime, "Cache-Control": "private, max-age=604800", "X-Content-Type-Options": "nosniff" } });
}
