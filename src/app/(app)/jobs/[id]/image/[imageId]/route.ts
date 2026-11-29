/** A picture from the job's quote (design, yard photo, line photo) for staff who can open the job, shown in its work order. */
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { db } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; imageId: string }> }) {
  const session = await requireAccess("production");
  const { id, imageId } = await params;
  const job = await db.job.findUnique({ where: { id }, select: { quoteId: true, customerId: true } });
  if (!job?.quoteId) return new Response("Not found", { status: 404 });
  await assertCustomer(session, job.customerId);
  const img = await db.quoteImage.findFirst({ where: { id: imageId, quoteId: job.quoteId }, select: { mime: true, data: true } });
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(img.data), { headers: { "Content-Type": img.mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
