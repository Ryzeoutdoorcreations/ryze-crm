/** Add or take off your emoji reaction on a message (Slack-style chips under it). Returns the message's reactions. */
import { db } from "@/lib/db";
import { groupReactions, openChannel } from "@/lib/chat";
import { chatSession, noStore } from "../_session";

/** One emoji: up to a few code points (skin tones, flags, ZWJ families), no letters or markup. */
const EMOJI_RE = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u{1F3FB}-\u{1F3FF}‍️⃣#*0-9])+$/u;
const MAX_KINDS = 30;

export async function POST(req: Request) {
  const r = await chatSession();
  if ("error" in r) return r.error;
  const { id, emoji: raw, on } = (await req.json().catch(() => ({}))) as { id?: string; emoji?: string; on?: boolean };
  const emoji = String(raw ?? "").trim();
  if (!emoji || emoji.length > 16 || !EMOJI_RE.test(emoji) || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(emoji)) return Response.json({ error: "Pick an emoji." }, { status: 400 });
  const m = id ? await db.chatMessage.findUnique({ where: { id }, select: { id: true, channelId: true, deletedAt: true } }) : null;
  if (!m || m.deletedAt || !(await openChannel(r.s, r.a, m.channelId))) return Response.json({ error: "That message is gone." }, { status: 404 });
  const key = { messageId_userId_emoji: { messageId: m.id, userId: r.s.user.id, emoji } };
  const has = await db.chatReaction.findUnique({ where: key, select: { id: true } });
  const want = typeof on === "boolean" ? on : !has;
  if (want && !has) {
    const kinds = await db.chatReaction.findMany({ where: { messageId: m.id }, distinct: ["emoji"], select: { emoji: true } });
    if (kinds.length >= MAX_KINDS && !kinds.some((k) => k.emoji === emoji)) return Response.json({ error: "That message has all the reactions it can hold." }, { status: 400 });
    await db.chatReaction.createMany({ data: [{ messageId: m.id, userId: r.s.user.id, emoji }], skipDuplicates: true });
  } else if (!want && has) {
    await db.chatReaction.deleteMany({ where: { messageId: m.id, userId: r.s.user.id, emoji } });
  }
  await db.chatMessage.update({ where: { id: m.id }, data: { reactedAt: new Date() } });
  const rows = await db.chatReaction.findMany({ where: { messageId: m.id }, orderBy: { createdAt: "asc" }, select: { emoji: true, userId: true, user: { select: { name: true } } } });
  return Response.json({ reactions: groupReactions(rows) }, { headers: noStore });
}
