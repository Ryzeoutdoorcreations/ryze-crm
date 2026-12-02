import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { channelTitle, chatAccess, history, markRead, openChannel } from "@/lib/chat";
import { Conversation } from "@/components/chat/conversation";

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const a = await chatAccess(s);
  const { id } = await params;
  const ch = await openChannel(s, a, id);
  if (!ch) notFound();
  const loadedAt = new Date();
  const [{ messages, more }, people, blocks] = await Promise.all([
    history(ch.id),
    db.user.findMany({ where: { active: true, deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, role: { select: { name: true } } } }),
    db.chatBlock.findMany({ where: { userId: s.user.id }, select: { blockedId: true } }),
    markRead(ch.id, s.user.id),
  ]);
  const team = ch.kind === "channel" && ch.visibility === "team";
  const me = ch.members.find((m) => m.userId === s.user.id);
  return (
    <Conversation key={ch.id} loadedAt={loadedAt.toISOString()} initial={messages} more={more}
      me={{ id: s.user.id, name: s.user.name }}
      channel={{ id: ch.id, kind: ch.kind, title: channelTitle(ch, s.user.id), name: ch.name ?? "", visibility: ch.visibility, description: ch.description ?? "",
        muted: !!me?.muted, team,
        members: team ? [] : ch.members.filter((m) => m.user.active && !m.user.deletedAt).map((m) => ({ id: m.userId, name: m.user.name, role: m.user.role.name })),
        memberCount: team ? null : ch.members.length }}
      canManage={ch.kind === "channel" && (a.manager || ch.createdById === s.user.id)} isManager={a.manager} blocked={blocks.map((b) => b.blockedId)}
      people={people.map((p) => ({ id: p.id, name: p.name, role: p.role.name }))} />
  );
}
