/** A price book item's drawing swatch (the pattern it fills shapes with on site drawings), for signed-in staff. */
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return new Response("Sign in", { status: 401 });
  const { id } = await params;
  const p = await db.product.findUnique({ where: { id }, select: { swatchMime: true, swatchData: true } });
  if (!p?.swatchData || !p.swatchMime) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(p.swatchData), { headers: { "Content-Type": p.swatchMime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
