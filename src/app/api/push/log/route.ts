/** The signed-in person's last alerts (sent, or skipped and why), for the Messages notifications card. */
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const rows = await db.pushLog.findMany({ where: { userId: s.user.id }, orderBy: { createdAt: "desc" }, take: 15,
    select: { id: true, title: true, result: true, ok: true, createdAt: true } });
  return Response.json({ rows }, { headers: { "Cache-Control": "no-store" } });
}
