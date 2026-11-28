/** A picture on a customer's proposal (e.g. the ArcSite design). The quote's token must match. */
import { db } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const img = await db.quoteImage.findFirst({ where: { id, quote: { publicToken: token } }, select: { mime: true, data: true } });
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(img.data), { headers: { "Content-Type": img.mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
