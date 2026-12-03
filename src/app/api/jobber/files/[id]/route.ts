/** A file copied from Jobber (documents; photos are served like any other photo). Anyone who can see customers. */
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { getFile } from "@/lib/jobber/storage";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s || !can(s.perms, "customers")) return new Response("Not found", { status: 404 });
  const { id } = await params;
  const f = await db.jobberFile.findUnique({ where: { id } });
  if (!f || f.status !== "saved") return new Response("Not found", { status: 404 });
  const bytes = await getFile(f);
  if (!bytes) return new Response("File missing from storage", { status: 404 });
  const safe = f.fileName.replace(/["\\\r\n]/g, "_");
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": f.contentType ?? "application/octet-stream", "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff", "Content-Disposition": `attachment; filename="${safe}"` } });
}
