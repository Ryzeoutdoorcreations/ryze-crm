/** The 3D pergola design picture for an install, for anyone who can see the install (the installer has no quote access). */
import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { canSeePergola, pergolaDesignFor } from "@/lib/pergola";
import { pergolaImageSource } from "@/lib/pergola-design";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAccess("pergola");
  const { id } = await params;
  if (!(await canSeePergola(session, id))) return new Response("Not found", { status: 404 });
  const install = await db.pergolaInstall.findUnique({ where: { id }, select: { contractId: true, contract: { select: { quoteId: true } } } });
  // the approved option's picture (each option has its own design, David 2026-12-15)
  const design = install?.contract ? await pergolaDesignFor(install.contractId) : null;
  const img = install?.contract && design ? await db.quoteImage.findFirst({ where: { quoteId: install.contract.quoteId, optionId: design.optionId,
    source: pergolaImageSource(Math.max(0, (Number(new URL(req.url).searchParams.get("n")) || 1) - 1)) }, orderBy: { createdAt: "desc" }, select: { mime: true, data: true } }) : null;
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(img.data), { headers: { "Content-Type": img.mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
