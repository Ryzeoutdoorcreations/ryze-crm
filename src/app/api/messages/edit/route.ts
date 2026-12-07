/** Edit the text of your own message (like Slack). Everyone sees the new text with "(edited)". No new alerts go out. */
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { GIF_BODY, MAX_BODY, MESSAGE_SELECT, openChannel, toMsg } from "@/lib/chat";
import { chatSession, noStore } from "../_session";

export async function POST(req: Request) {
  const r = await chatSession();
  if ("error" in r) return r.error;
  const { id, body } = (await req.json().catch(() => ({}))) as { id?: string; body?: string };
  const text = String(body ?? "").trim().slice(0, MAX_BODY);
  const m = id ? await db.chatMessage.findUnique({ where: { id }, select: { id: true, channelId: true, userId: true, body: true, deletedAt: true, card: true, _count: { select: { attachments: true } } } }) : null;
  if (!m || m.deletedAt || !(await openChannel(r.s, r.a, m.channelId))) return Response.json({ error: "That message is gone." }, { status: 404 });
  if (m.userId !== r.s.user.id) return Response.json({ error: "You can only edit your own messages." }, { status: 403 });
  if (m.card || GIF_BODY.test(m.body.trim())) return Response.json({ error: "This message can't be edited." }, { status: 400 });
  if (!text && !m._count.attachments) return Response.json({ error: "Type something, or delete the message instead." }, { status: 400 });
  if (text === m.body) {
    const same = await db.chatMessage.findUniqueOrThrow({ where: { id: m.id }, select: MESSAGE_SELECT });
    return Response.json({ message: toMsg(same) }, { headers: noStore });
  }
  const saved = await db.chatMessage.update({ where: { id: m.id }, data: { body: text, editedAt: new Date() }, select: MESSAGE_SELECT });
  await audit(r.s.user.id, "chat_message", m.id, "edit", { channelId: m.channelId, before: m.body.slice(0, 500) });
  return Response.json({ message: toMsg(saved) }, { headers: noStore });
}
