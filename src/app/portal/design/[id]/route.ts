/** A design (site drawing / pergola or outdoor kitchen 3D) on one of the signed-in customer's own proposals, for the portal Photos tab. */
import { db } from "@/lib/db";
import { portalCustomerId } from "@/lib/portal";
import { QUOTE_SHOWN } from "@/lib/portal-view";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const customerId = await portalCustomerId();
  if (!customerId) return new Response("Not found", { status: 404 });
  const img = await db.quoteImage.findFirst({ where: { id, lineItemId: null, quote: { customerId, publicToken: { not: null }, status: { in: QUOTE_SHOWN } } }, select: { mime: true, data: true } });
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(img.data), { headers: { "Content-Type": img.mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
