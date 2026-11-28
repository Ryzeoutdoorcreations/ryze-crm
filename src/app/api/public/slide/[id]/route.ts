/** A presentation slide photo. Public: slides are company marketing shown in customers' homes. */
import { db } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await db.presentationSlide.findUnique({ where: { id }, select: { imageMime: true, imageData: true } });
  if (!s?.imageData || !s.imageMime) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(s.imageData), { headers: { "Content-Type": s.imageMime, "Cache-Control": "public, max-age=604800, immutable", "X-Content-Type-Options": "nosniff" } });
}
