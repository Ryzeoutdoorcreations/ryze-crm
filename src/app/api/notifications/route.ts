/** The 🔔 inbox: GET the latest 50 for the signed-in person; POST { ids } or { all: true } marks them read. */
import { getSession } from "@/lib/auth";
import { markRead, recentNotifications, unreadCount } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getSession();
  if (!s) return Response.json({ items: [], unread: 0 }, { status: 401 });
  const [items, unread] = await Promise.all([recentNotifications(s.user.id), unreadCount(s.user.id)]);
  return Response.json({ items, unread }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ ok: false }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { ids?: unknown; all?: unknown };
  const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string").slice(0, 200) : [];
  if (body.all === true) await markRead(s.user.id, "all");
  else if (ids.length) await markRead(s.user.id, ids);
  return Response.json({ ok: true, unread: await unreadCount(s.user.id) });
}
