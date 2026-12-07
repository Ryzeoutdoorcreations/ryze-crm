/** A bug report's screenshot, for the person who sent it and for the Owner and Admins. */
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManageBugs } from "@/lib/bug-reports";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Sign in", { status: 401 });
  const { id } = await params;
  const r = await db.bugReport.findUnique({ where: { id }, select: { shot: true, userId: true } });
  if (!r?.shot || (r.userId !== s.user.id && !canManageBugs(s.user.role.key))) return new Response("Not found", { status: 404 });
  const buf = Buffer.from(r.shot);
  const type = buf[0] === 0x89 ? "image/png" : buf[8] === 0x57 && buf[9] === 0x45 ? "image/webp" : "image/jpeg";
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": type, "Cache-Control": "private, max-age=3600" } });
}
