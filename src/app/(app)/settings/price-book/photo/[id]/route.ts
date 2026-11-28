/** A price book photo for signed-in staff (the price book and quote editor). */
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession())) return new Response("Sign in", { status: 401 });
  const { id } = await params;
  const p = await db.product.findUnique({ where: { id }, select: { imageMime: true, imageData: true } });
  if (!p?.imageData || !p.imageMime) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(p.imageData), { headers: { "Content-Type": p.imageMime, "Cache-Control": "private, max-age=604800", "X-Content-Type-Options": "nosniff" } });
}
