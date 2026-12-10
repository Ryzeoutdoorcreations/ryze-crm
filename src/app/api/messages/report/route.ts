/**
 * Report a message (Apple's user-generated content rule). The Owner, Admins and Sales Managers get a 🔔
 * notification that opens the conversation; any of them can delete the message from its ⋯ menu.
 */
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { openChannel } from "@/lib/chat";
import { approvers, notify } from "@/lib/notifications";
import { chatSession } from "../_session";

export async function POST(req: Request) {
  const r = await chatSession();
  if ("error" in r) return r.error;
  const { id, reason } = (await req.json().catch(() => ({}))) as { id?: string; reason?: string };
  const m = id ? await db.chatMessage.findUnique({ where: { id }, select: { id: true, channelId: true, userId: true, body: true, deletedAt: true, user: { select: { name: true } } } }) : null;
  if (!m || m.deletedAt || !(await openChannel(r.s, r.a, m.channelId))) return Response.json({ error: "That message is gone." }, { status: 404 });
  const why = String(reason ?? "").trim().slice(0, 300);
  await audit(r.s.user.id, "chat_message", m.id, "report", { channelId: m.channelId, author: m.userId, reason: why });
  const to = (await approvers(r.s.user.id)).filter((uid) => uid !== m.userId);
  const quote = m.body ? `"${m.body.slice(0, 120)}"` : "a photo";
  await notify(to, "message_report", { title: `🚩 ${r.s.user.name} reported a message`, body: `From ${m.user.name}: ${quote}${why ? ` · ${why}` : ""}`, url: `/messages/${m.channelId}` }, { alert: "message_report", actorId: r.s.user.id, except: [m.userId] });
  return Response.json({ ok: true });
}
