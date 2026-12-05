/** The 3D pergola design picture for an install, for anyone who can see the install (the installer has no quote access). */
import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { canSeePergola } from "@/lib/pergola";
import { pergolaImageSource } from "@/lib/pergola-design";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAccess("pergola");
  const { id } = await params;
  if (!(await canSeePergola(session, id))) return new Response("Not found", { status: 404 });
  const install = await db.pergolaInstall.findUnique({ where: { id }, select: { contract: { select: { quoteId: true } } } });
  const img = install?.contract ? await db.quoteImage.findFirst({ where: { quoteId: install.contract.quoteId, source: pergolaImageSource(Math.max(0, (Number(new URL(req.url).searchParams.get("n")) || 1) - 1)) }, orderBy: { createdAt: "desc" }, select: { mime: true, data: true } }) : null;
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(img.data), { headers: { "Content-Type": img.mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
