"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { setSetting } from "@/lib/settings";
import { chatAccess, cleanName, dmWith, fillTeamChannel, openChannel } from "@/lib/chat";

async function who() {
  const s = await getSession();
  if (!s) redirect("/login");
  const a = await chatAccess(s);
  if (!a.allowed) throw new Error("Messages aren't turned on for you.");
  return { s, a };
}
const ids = (f: FormData) => f.getAll("userIds").map(String).filter(Boolean);

export async function startDmAction(f: FormData) {
  const { s } = await who();
  const ch = await dmWith(s.user.id, ids(f));
  redirect(`/messages/${ch.id}`);
}

export async function createChannelAction(_: unknown, f: FormData): Promise<{ error?: string }> {
  const { s, a } = await who();
  if (!a.createChannels) return { error: "Field crew can't start channels." };
  const name = cleanName(String(f.get("name") ?? ""));
  if (!name) return { error: "Give the channel a name." };
  if (await db.chatChannel.count({ where: { kind: "channel", name, archivedAt: null } })) return { error: `There's already a #${name} channel.` };
  const visibility = f.get("visibility") === "private" ? "private" : "team";
  const members = [...new Set([s.user.id, ...(visibility === "private" ? ids(f) : [])])];
  const ch = await db.chatChannel.create({ data: { kind: "channel", name, visibility, description: String(f.get("description") ?? "").trim().slice(0, 200) || null, createdById: s.user.id,
    members: { create: members.map((userId) => ({ userId })) } } });
  if (visibility === "team") await fillTeamChannel(ch.id);
  await audit(s.user.id, "chat_channel", ch.id, "create", { name, visibility });
  redirect(`/messages/${ch.id}`);
}

/** Channel owner (creator) or a manager. */
async function manageable(channelId: string) {
  const { s, a } = await who();
  const ch = await openChannel(s, a, channelId);
  if (!ch) throw new Error("That conversation is gone.");
  return { s, a, ch, canManage: a.manager || ch.createdById === s.user.id };
}

export async function addMembersAction(f: FormData) {
  const { s, ch } = await manageable(String(f.get("channelId")));
  if (ch.kind === "channel" && ch.visibility === "team") throw new Error("Everyone on the team is already in this channel.");
  const add = ids(f).filter((id) => !ch.members.some((m) => m.userId === id));
  const ok = await db.user.findMany({ where: { id: { in: add }, active: true, deletedAt: null }, select: { id: true } });
  if (ch.kind === "dm") {
    // Adding someone to a DM starts a new group conversation, so the old one stays private.
    const next = await dmWith(s.user.id, [...ch.members.map((m) => m.userId), ...ok.map((u) => u.id)]);
    redirect(`/messages/${next.id}`);
  }
  await db.chatMember.createMany({ data: ok.map((u) => ({ channelId: ch.id, userId: u.id })), skipDuplicates: true });
  await audit(s.user.id, "chat_channel", ch.id, "add_members", { userIds: ok.map((u) => u.id) });
  revalidatePath(`/messages/${ch.id}`);
}

export async function removeMemberAction(f: FormData) {
  const { s, ch, canManage } = await manageable(String(f.get("channelId")));
  const userId = String(f.get("userId"));
  if (ch.kind !== "channel" || ch.visibility === "team") throw new Error("People can't be removed from this conversation.");
  if (userId !== s.user.id && !canManage) throw new Error("Only the person who made this channel or a manager can remove people.");
  await db.chatMember.deleteMany({ where: { channelId: ch.id, userId } });
  await audit(s.user.id, "chat_channel", ch.id, userId === s.user.id ? "leave" : "remove_member", { userId });
  if (userId === s.user.id) redirect("/messages");
  revalidatePath(`/messages/${ch.id}`);
}

export async function setMutedAction(f: FormData) {
  const { s, ch } = await manageable(String(f.get("channelId")));
  const muted = f.get("muted") === "1";
  await db.chatMember.upsert({ where: { channelId_userId: { channelId: ch.id, userId: s.user.id } }, update: { muted }, create: { channelId: ch.id, userId: s.user.id, muted } });
  revalidatePath(`/messages/${ch.id}`);
}

export async function editChannelAction(f: FormData) {
  const { s, ch, canManage } = await manageable(String(f.get("channelId")));
  if (ch.kind !== "channel" || !canManage) throw new Error("Only the person who made this channel or a manager can change it.");
  const name = cleanName(String(f.get("name") ?? "")) || ch.name;
  if (name !== ch.name && (await db.chatChannel.count({ where: { kind: "channel", name, archivedAt: null, id: { not: ch.id } } }))) throw new Error(`There's already a #${name} channel.`);
  const visibility = f.get("visibility") === "private" ? "private" : f.get("visibility") === "team" ? "team" : ch.visibility;
  await db.chatChannel.update({ where: { id: ch.id }, data: { name, visibility, description: String(f.get("description") ?? "").trim().slice(0, 200) || null } });
  if (visibility === "team" && ch.visibility !== "team") await fillTeamChannel(ch.id);
  // Going private keeps everyone who had opened it; they can be removed one by one.
  await audit(s.user.id, "chat_channel", ch.id, "edit", { name, visibility });
  revalidatePath(`/messages/${ch.id}`);
}

export async function archiveChannelAction(f: FormData) {
  const { s, ch, canManage } = await manageable(String(f.get("channelId")));
  if (ch.kind !== "channel" || !canManage) throw new Error("Only the person who made this channel or a manager can archive it.");
  await db.chatChannel.update({ where: { id: ch.id }, data: { archivedAt: new Date() } });
  await audit(s.user.id, "chat_channel", ch.id, "archive");
  redirect("/messages");
}

/** Owners and managers: what Field Crew can see in Messages. */
export async function setFieldCrewAction(f: FormData) {
  const { s, a } = await who();
  if (!a.manager) throw new Error("Only managers can change this.");
  const v = String(f.get("mode"));
  if (!["added", "all", "none"].includes(v)) throw new Error("Pick an option.");
  await setSetting("messages.fieldCrew", v, s.user.id);
  await audit(s.user.id, "setting", "messages.fieldCrew", "update", { value: v });
  revalidatePath("/messages", "layout");
}
