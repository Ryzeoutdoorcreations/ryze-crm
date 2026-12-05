/**
 * A picture from the job's quote (design, yard photo, line photo) for staff who can open the job, shown in its work order.
 * The job's own Field Crew can open them too, so the design is on My jobs (David, 2026-12-05).
 */
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { assertCustomer } from "@/lib/scope";
import { crewOnJob } from "@/lib/projects";
import { db } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; imageId: string }> }) {
  const session = await getSession();
  if (!session) return new Response("Please sign in", { status: 401 });
  const { id, imageId } = await params;
  const job = await db.job.findUnique({ where: { id }, select: { quoteId: true, customerId: true } });
  if (!job?.quoteId) return new Response("Not found", { status: 404 });
  if (can(session.perms, "production")) await assertCustomer(session, job.customerId);
  else if (!(can(session.perms, "projects") && (await crewOnJob(session, id)))) return new Response("Not found", { status: 404 });
  const img = await db.quoteImage.findFirst({ where: { id: imageId, quoteId: job.quoteId }, select: { mime: true, data: true } });
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(img.data), { headers: { "Content-Type": img.mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
