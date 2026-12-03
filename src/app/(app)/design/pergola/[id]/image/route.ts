/** The picture of a Ryze Design Tool pergola draft, for its maker (and managers). */
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireAccess("quotes");
  const { id } = await params;
  const d = await db.pergolaDraft.findUnique({ where: { id }, select: { createdById: true, imageMime: true, imageData: true } });
  if (!d?.imageData || !d.imageMime || (d.createdById !== s.user.id && !can(s.perms, "quotes", "approve"))) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(d.imageData), { headers: { "Content-Type": d.imageMime, "Cache-Control": "private, max-age=60", "X-Content-Type-Options": "nosniff" } });
}
