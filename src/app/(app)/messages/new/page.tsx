import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { chatAccess } from "@/lib/chat";
import { NewConversation } from "@/components/chat/new-conversation";

export default async function NewMessage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const a = await chatAccess(s);
  const { tab } = await searchParams;
  const people = await db.user.findMany({ where: { active: true, deletedAt: null, id: { not: s.user.id } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: { select: { name: true } } } });
  return <NewConversation people={people.map((p) => ({ id: p.id, name: p.name, role: p.role.name }))} canCreate={a.createChannels} tab={tab === "channel" && a.createChannels ? "channel" : "dm"} />;
}
