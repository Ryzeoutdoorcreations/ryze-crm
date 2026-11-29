/** The unread count on the top bar's Messages button. */
import { getSession } from "@/lib/auth";
import { chatAccess, unreadTotal } from "@/lib/chat";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getSession();
  if (!s) return Response.json({ total: 0 }, { status: 401 });
  return Response.json({ total: await unreadTotal(s, await chatAccess(s)) }, { headers: { "Cache-Control": "no-store" } });
}
