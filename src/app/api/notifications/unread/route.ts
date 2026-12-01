/** The unread count on the top bar's 🔔. ?path= is the page being looked at: notifications pointing at it count as read. */
import { getSession } from "@/lib/auth";
import { markReadForPath, unreadCount } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ total: 0 }, { status: 401 });
  const path = new URL(req.url).searchParams.get("path");
  if (path) await markReadForPath(s.user.id, path.slice(0, 300));
  return Response.json({ total: await unreadCount(s.user.id) }, { headers: { "Cache-Control": "no-store" } });
}
