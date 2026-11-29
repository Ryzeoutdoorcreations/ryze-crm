/** Delete a message: your own, or anyone's for managers. It disappears for everyone. */
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { openChannel } from "@/lib/chat";
import { chatSession } from "../_session";

export async function POST(req: Request) {
  const r = await chatSession();
  if ("error" in r) return r.error;
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  const m = id ? await db.chatMessage.findUnique({ where: { id }, select: { id: true, channelId: true, userId: true, deletedAt: true } }) : null;
  if (!m || !(await openChannel(r.s, r.a, m.channelId))) return Response.json({ error: "Not found" }, { status: 404 });
  if (m.userId !== r.s.user.id && !r.a.manager) return Response.json({ error: "You can only delete your own messages." }, { status: 403 });
  if (!m.deletedAt) {
    await db.$transaction([
      db.chatAttachment.deleteMany({ where: { messageId: m.id } }),
      db.chatMessage.update({ where: { id: m.id }, data: { deletedAt: new Date(), body: "" } }),
    ]);
    await audit(r.s.user.id, "chat_message", m.id, "delete", { channelId: m.channelId, byAuthor: m.userId === r.s.user.id });
  }
  return Response.json({ ok: true });
}
