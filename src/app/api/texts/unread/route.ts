/** The unread count on the top bar's customer texts button. */
import { getSession } from "@/lib/auth";
import { unreadTexts } from "@/lib/customer-texts";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getSession();
  if (!s) return Response.json({ total: 0 }, { status: 401 });
  return Response.json({ total: await unreadTexts(s) }, { headers: { "Cache-Control": "no-store" } });
}
