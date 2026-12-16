/**
 * Every top-bar count in one request (🔔 notifications, 💬 team messages, 📱 customer texts), so the bar asks the server
 * once every 30 seconds instead of three times. ?path= is the page being looked at: notifications pointing at it count
 * as read. Speed pass 2026-12-03.
 */
import { getSession } from "@/lib/auth";
import { markReadForPath, unreadCount } from "@/lib/notifications";
import { chatAccess, unreadTotal } from "@/lib/chat";
import { after } from "next/server";
import { syncTextsSoon, unreadTexts } from "@/lib/customer-texts";
import { syncAppBadge } from "@/lib/push";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ notifications: 0, messages: 0, texts: 0 }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const path = q.get("path");
  const want = new Set((q.get("want") ?? "").split(","));
  // Anyone with RyzeOS open keeps customer texts flowing in from GoHighLevel (at most one check every 45 s for everybody).
  if (want.has("texts")) after(() => syncTextsSoon("app").then(() => {}));
  const [notifications, messages, texts] = await Promise.all([
    (async () => { if (path) await markReadForPath(s.user.id, path.slice(0, 300)); return unreadCount(s.user.id); })(),
    want.has("messages") ? chatAccess(s).then((a) => (a.allowed ? unreadTotal(s, a) : 0)) : 0,
    want.has("texts") ? unreadTexts(s) : 0,
  ]);
  // The app icon's red number is unread team messages (same as message alerts set it): bring it in line once they're read.
  after(() => syncAppBadge(s.user.id, messages).catch(() => {}));
  return Response.json({ notifications, messages, texts }, { headers: { "Cache-Control": "no-store" } });
}
