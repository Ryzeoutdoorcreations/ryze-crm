/** A quote picture (e.g. the customer's yard photo) for signed-in staff who can see the quote. */
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { db } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; imageId: string }> }) {
  const session = await requireAccess("quotes");
  const { id, imageId } = await params;
  const img = await db.quoteImage.findFirst({ where: { id: imageId, quoteId: id }, select: { mime: true, data: true, quote: { select: { customerId: true } } } });
  if (!img) return new Response("Not found", { status: 404 });
  await assertCustomer(session, img.quote.customerId);
  return new Response(new Uint8Array(img.data), { headers: { "Content-Type": img.mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
