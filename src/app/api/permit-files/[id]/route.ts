/** A permit document, for people with production access. */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s || !can(s.perms, "production")) return new Response("Not found", { status: 404 });
  const { id } = await params;
  const f = await db.jobPermitFile.findUnique({ where: { id }, select: { name: true, mime: true, data: true } });
  if (!f) return new Response("Not found", { status: 404 });
  const mime = /^(image\/(jpeg|png|gif|webp|heic|heif)|application\/pdf)$/.test(f.mime) ? f.mime : "application/octet-stream";
  return new Response(new Uint8Array(f.data), { headers: { "Content-Type": mime, "Cache-Control": "private, max-age=604800, immutable", "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `inline; filename="${f.name.replace(/[^\w.\- ]/g, "_")}"` } });
}
