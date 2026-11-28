/** A color/material swatch photo. Public: swatches show on customer proposals and aren't sensitive. */
import { db } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const o = await db.selectionOption.findUnique({ where: { id }, select: { imageMime: true, imageData: true } });
  if (!o?.imageData || !o.imageMime) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(o.imageData), { headers: { "Content-Type": o.imageMime, "Cache-Control": "public, max-age=604800, immutable", "X-Content-Type-Options": "nosniff" } });
}
