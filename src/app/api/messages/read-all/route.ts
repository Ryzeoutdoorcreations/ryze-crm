/** "Mark all as read" on Catch Up: everything this person can see counts as read now. */
import { db } from "@/lib/db";
import { chatSession, noStore } from "../_session";
import { visibleWhere } from "@/lib/chat";

export async function POST() {
  const r = await chatSession();
  if ("error" in r) return r.error;
  await db.chatMember.updateMany({ where: { userId: r.s.user.id, channel: visibleWhere(r.s.user.id, r.a) }, data: { lastReadAt: new Date() } });
  return Response.json({ ok: true }, { headers: noStore });
}
