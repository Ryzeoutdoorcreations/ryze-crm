/** One realistic picture of a site drawing (without its measurements; the screen draws those on top). */
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { db } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; renderId: string }> }) {
  const session = await requireAccess("quotes");
  const { id, renderId } = await params;
  const r = await db.drawingRender.findFirst({ where: { id: renderId, drawingId: id, status: "done" }, select: { mime: true, data: true, drawing: { select: { customerId: true } } } });
  if (!r?.data || !r.mime) return new Response("Not found", { status: 404 });
  await assertCustomer(session, r.drawing.customerId);
  return new Response(new Uint8Array(r.data), { headers: { "Content-Type": r.mime, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
}
