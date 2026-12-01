/** Star (or unstar) a conversation for this person: it moves to the Starred section on Messages home. */
import { db } from "@/lib/db";
import { openChannel } from "@/lib/chat";
import { chatSession, noStore } from "../_session";

export async function POST(req: Request) {
  const r = await chatSession();
  if ("error" in r) return r.error;
  const { channelId, starred } = (await req.json().catch(() => ({}))) as { channelId?: string; starred?: boolean };
  const ch = channelId ? await openChannel(r.s, r.a, channelId) : null;
  if (!ch) return Response.json({ error: "Not found" }, { status: 404 });
  await db.chatMember.upsert({ where: { channelId_userId: { channelId: ch.id, userId: r.s.user.id } },
    update: { starred: !!starred }, create: { channelId: ch.id, userId: r.s.user.id, starred: !!starred } });
  return Response.json({ ok: true }, { headers: noStore });
}
