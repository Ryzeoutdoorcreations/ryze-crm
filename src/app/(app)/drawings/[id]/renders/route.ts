/** The realistic pictures made of a site drawing, newest first (the picture screen asks every few seconds while some are being made). */
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { db } from "@/lib/db";
import { listRenders, rendersBlocked } from "@/lib/drawing-renders";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAccess("quotes");
  const { id } = await params;
  const d = await db.siteDrawing.findUnique({ where: { id }, select: { customerId: true } });
  if (!d) return new Response("Not found", { status: 404 });
  await assertCustomer(session, d.customerId);
  const [renders, blocked] = await Promise.all([listRenders(id), rendersBlocked()]);
  return Response.json({ renders, blocked }, { headers: { "Cache-Control": "no-store" } });
}
