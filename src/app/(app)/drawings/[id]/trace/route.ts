/** The picture a site drawing is traced over (Add image), for staff who can see the customer. ?v= changes with each upload. */
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { db } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAccess("quotes");
  const { id } = await params;
  const d = await db.siteDrawing.findUnique({ where: { id }, select: { customerId: true, traceMime: true, traceData: true } });
  if (!d?.traceData || !d.traceMime) return new Response("Not found", { status: 404 });
  await assertCustomer(session, d.customerId);
  return new Response(new Uint8Array(d.traceData), { headers: { "Content-Type": d.traceMime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
