/**
 * Team messaging (David, 2026-11-29: so Ryze doesn't need Slack).
 *
 * - Channels: "team" channels include every staff member automatically; "private" channels only the people added.
 * - Direct messages: one-to-one or a small group. The same people always land in the same conversation.
 * - Field Crew (mostly subcontractors) follow the "messages.fieldCrew" setting: by default they only see DMs and the
 *   private channels they're added to, never the company-wide channels.
 */
import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { can, type PermissionMap } from "./permissions";
import { getSetting } from "./settings";
import type { SaleCard } from "./sale-card";
import type { ReviewCard } from "./review-card";

export type ChatSession = { user: { id: string; name: string; role: { key: string } }; perms: PermissionMap };

/** Field Crew and Pergola Installers (subcontractors): only DMs and the channels they're added to, per messages.fieldCrew. */
export const CREW_ROLES = ["installer", "pergola_installer"];
export const isFieldCrew = (s: ChatSession) => CREW_ROLES.includes(s.user.role.key);

/** What this person may do in Messages. */
export async function chatAccess(s: ChatSession) {
  const crew = isFieldCrew(s);
  const mode = crew ? await getSetting("messages.fieldCrew") : "all";
  return {
    allowed: mode !== "none",
    teamChannels: mode === "all",
    /** Start channels. Field crew can't. */
    createChannels: !crew,
    /** Rename, archive and remove people from any channel, and choose what field crew can see. */
    manager: ["owner", "general_manager", "office"].includes(s.user.role.key) || can(s.perms, "settings"),
  };
}
export type ChatAccess = Awaited<ReturnType<typeof chatAccess>>;

/** Conversations this person can open. */
export const visibleWhere = (userId: string, a: ChatAccess): Prisma.ChatChannelWhereInput => ({
  archivedAt: null,
  OR: [
    { visibility: { not: "team" }, members: { some: { userId } } },
    { kind: "dm", members: { some: { userId } } },
    ...(a.teamChannels ? [{ kind: "channel", visibility: "team" }] : []),
  ],
});

/**
 * Puts this person in every team channel they're not in yet. What was said before their account was made counts as
 * read; anything after (or everything, for a channel newer than them) shows as unread.
 */
export async function joinTeamChannels(userId: string, a: ChatAccess) {
  if (!a.teamChannels) return;
  const missing = await db.chatChannel.findMany({ where: { kind: "channel", visibility: "team", archivedAt: null, members: { none: { userId } } }, select: { id: true, createdAt: true } });
  if (!missing.length) return;
  const u = await db.user.findUnique({ where: { id: userId }, select: { createdAt: true } });
  const since = u?.createdAt ?? new Date();
  await db.chatMember.createMany({ data: missing.map((c) => ({ channelId: c.id, userId, lastReadAt: c.createdAt > since ? c.createdAt : since })), skipDuplicates: true });
}

/** Everyone on staff (and field crew, if they see everything) joins a new team channel right away, so they get alerts. */
export async function fillTeamChannel(channelId: string) {
  const crewAll = (await getSetting("messages.fieldCrew")) === "all";
  const users = await db.user.findMany({ where: { active: true, deletedAt: null, ...(crewAll ? {} : { role: { key: { notIn: CREW_ROLES } } }) }, select: { id: true } });
  await db.chatMember.createMany({ data: users.map((u) => ({ channelId, userId: u.id, lastReadAt: new Date(0) })), skipDuplicates: true });
}

/** Opens a conversation for this person, or null if they can't see it. */
const CHANNEL_INCLUDE = { members: { include: { user: { select: { id: true, name: true, active: true, deletedAt: true, role: { select: { name: true, key: true } } } } }, orderBy: { joinedAt: "asc" } } } satisfies Prisma.ChatChannelInclude;
export async function openChannel(s: ChatSession, a: ChatAccess, channelId: string) {
  return db.chatChannel.findFirst({ where: { id: channelId, AND: [visibleWhere(s.user.id, a)] }, include: CHANNEL_INCLUDE });
}
/** A channel for RyzeOS's own posts (no visibility check: the caller decides who posts). */
export async function loadChannel(channelId: string) {
  return db.chatChannel.findUnique({ where: { id: channelId }, include: CHANNEL_INCLUDE });
}
export type OpenChannel = NonNullable<Awaited<ReturnType<typeof openChannel>>>;

/** What a conversation is called for this person: "# sales", or the other people's names for a DM. */
export function channelTitle(c: { kind: string; name: string | null; members: { userId: string; user: { name: string } }[] }, meId: string) {
  if (c.kind !== "dm") return c.name ?? "channel";
  const others = c.members.filter((m) => m.userId !== meId).map((m) => m.user.name);
  if (!others.length) return "Just you";
  return others.length === 1 ? others[0] : others.map((n) => n.split(" ")[0]).join(", ");
}

export type ChatSummary = {
  id: string; kind: string; title: string; visibility: string; unread: number; muted: boolean; starred: boolean;
  /** Unread messages that @mention this person (or @here / @channel / @everyone). */
  mentions: number;
  /** For a one-to-one DM, the other person (their avatar color). */
  otherId: string | null;
  lastAt: string; preview: string; lastBy: string | null;
};

const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * A Postgres regex (used with ~*) that finds an @mention of this person: "@David", "@David Ponce", or the whole-room
 * words @here, @channel and @everyone.
 */
export function mentionRegex(name: string) {
  const full = name.trim().replace(/\s+/g, " ");
  const first = full.split(" ")[0] ?? full;
  const names = [...new Set([full, first].filter(Boolean).map(escapeRe))].map((n) => n.replace(/ /g, "\\s+"));
  return `@(${[...names, "here", "channel", "everyone"].join("|")})([^a-z0-9]|$)`;
}
/** Same test in JavaScript (for the push alert and for highlighting). */
export const mentions = (body: string, name: string) => new RegExp(mentionRegex(name), "i").test(body);

/** The conversation list: newest first, with unread counts and the last message. */
export async function summaries(s: ChatSession, a: ChatAccess): Promise<{ channels: ChatSummary[]; total: number }> {
  const me = s.user.id;
  await joinTeamChannels(me, a);
  const rows = await db.chatChannel.findMany({ where: visibleWhere(me, a), orderBy: { lastMessageAt: "desc" }, take: 200,
    select: { id: true, kind: true, name: true, visibility: true, lastMessageAt: true,
      members: { select: { userId: true, lastReadAt: true, muted: true, starred: true, user: { select: { name: true } } } },
      messages: { where: { deletedAt: null }, orderBy: { createdAt: "desc" }, take: 1, select: { body: true, userId: true, user: { select: { name: true } }, _count: { select: { attachments: true } } } } } });
  const ids = rows.map((r) => r.id);
  // Counted up to 100 per conversation (shown as "99+"), so a long-unread channel never slows this down.
  const mention = mentionRegex(s.user.name);
  const counts = ids.length ? await db.$queryRaw<{ channelId: string; n: bigint; at: bigint }[]>`
    SELECT cm."channelId", (SELECT COUNT(*) FROM (SELECT 1 FROM "ChatMessage" m
      WHERE m."channelId" = cm."channelId" AND m."createdAt" > cm."lastReadAt" AND m."userId" <> ${me} AND m."deletedAt" IS NULL LIMIT ${UNREAD_CAP}) x)::bigint AS n,
      (SELECT COUNT(*) FROM (SELECT 1 FROM "ChatMessage" m
      WHERE m."channelId" = cm."channelId" AND m."createdAt" > cm."lastReadAt" AND m."userId" <> ${me} AND m."deletedAt" IS NULL AND m.body ~* ${mention} LIMIT ${UNREAD_CAP}) y)::bigint AS at
    FROM "ChatMember" cm WHERE cm."userId" = ${me} AND cm."channelId" IN (${Prisma.join(ids)})` : [];
  const unread = new Map(counts.map((c) => [c.channelId, Number(c.n)]));
  const mentioned = new Map(counts.map((c) => [c.channelId, Number(c.at)]));
  const channels = rows.map((r) => {
    const mine = r.members.find((m) => m.userId === me);
    const last = r.messages[0];
    const preview = last ? (GIF_BODY.test(last.body.trim()) ? "GIF" : last.body.trim() || (last._count.attachments ? "📷 Photo" : "")) : r.kind === "dm" ? "Say hello" : "No messages yet";
    const others = r.members.filter((m) => m.userId !== me);
    return { id: r.id, kind: r.kind, title: channelTitle(r, me), visibility: r.visibility, unread: unread.get(r.id) ?? 0, muted: !!mine?.muted,
      starred: !!mine?.starred, mentions: mentioned.get(r.id) ?? 0, otherId: r.kind === "dm" && others.length === 1 ? others[0].userId : null,
      lastAt: r.lastMessageAt.toISOString(), preview: preview.slice(0, 120),
      lastBy: last ? (last.userId === me ? "You" : last.user.name.split(" ")[0]) : null };
  });
  return { channels, total: channels.reduce((n, c) => n + (c.muted ? 0 : c.unread), 0) };
}

export type ActivityItem = {
  id: string; channelId: string; channelKind: string; channelTitle: string; private: boolean; groupDm: boolean;
  userId: string; userName: string; body: string; at: string; unread: boolean; mention: boolean;
};

/** Ids of the conversations this person can open, and when they last read each. */
async function myChannels(s: ChatSession, a: ChatAccess) {
  await joinTeamChannels(s.user.id, a);
  return db.chatChannel.findMany({ where: visibleWhere(s.user.id, a), select: { id: true, kind: true, name: true, visibility: true,
    members: { select: { userId: true, lastReadAt: true, user: { select: { name: true } } } } } });
}

const toItem = (meId: string, name: string, chans: Awaited<ReturnType<typeof myChannels>>) => {
  const byId = new Map(chans.map((c) => [c.id, c]));
  return (m: { id: string; channelId: string; userId: string; body: string; createdAt: Date; user: { name: string }; _count: { attachments: number } }): ActivityItem => {
    const c = byId.get(m.channelId)!;
    const read = c.members.find((x) => x.userId === meId)?.lastReadAt;
    const body = GIF_BODY.test(m.body.trim()) ? "GIF" : m.body.trim() || (m._count.attachments ? "📷 Photo" : "");
    return { id: m.id, channelId: m.channelId, channelKind: c.kind, channelTitle: channelTitle(c, meId), private: c.kind === "channel" && c.visibility !== "team",
      groupDm: c.kind === "dm" && c.members.length > 2, userId: m.userId, userName: m.user.name, body: body.slice(0, 300), at: m.createdAt.toISOString(),
      unread: m.userId !== meId && (!read || m.createdAt > read), mention: m.userId !== meId && mentions(m.body, name) };
  };
};
const ITEM_SELECT = { id: true, channelId: true, userId: true, body: true, createdAt: true, user: { select: { name: true } }, _count: { select: { attachments: true } } } as const;

/** The Activity tab: the last 30 days of @mentions and direct messages sent to this person, newest first. */
export async function activity(s: ChatSession, a: ChatAccess): Promise<ActivityItem[]> {
  const me = s.user.id;
  const chans = await myChannels(s, a);
  if (!chans.length) return [];
  const dmIds = chans.filter((c) => c.kind === "dm").map((c) => c.id);
  const chanIds = chans.filter((c) => c.kind !== "dm").map((c) => c.id);
  const since = new Date(Date.now() - 30 * 86_400_000);
  const hits = chanIds.length ? await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM "ChatMessage" WHERE "channelId" IN (${Prisma.join(chanIds)}) AND "userId" <> ${me} AND "deletedAt" IS NULL
      AND "createdAt" > ${since} AND body ~* ${mentionRegex(s.user.name)} ORDER BY "createdAt" DESC LIMIT 60` : [];
  const rows = await db.chatMessage.findMany({ where: { deletedAt: null, userId: { not: me }, createdAt: { gt: since },
    OR: [{ id: { in: hits.map((h) => h.id) } }, { channelId: { in: dmIds } }] }, orderBy: { createdAt: "desc" }, take: 60, select: ITEM_SELECT });
  return rows.map(toItem(me, s.user.name, chans));
}

/** The Search tab: messages containing the words, in conversations this person can open, newest first. */
export async function searchMessages(s: ChatSession, a: ChatAccess, q: string): Promise<ActivityItem[]> {
  const words = q.trim().split(/\s+/).filter((w) => w.length > 1).slice(0, 6);
  if (!words.length) return [];
  const chans = await myChannels(s, a);
  if (!chans.length) return [];
  const rows = await db.chatMessage.findMany({ where: { deletedAt: null, channelId: { in: chans.map((c) => c.id) },
    AND: words.map((w) => ({ body: { contains: w, mode: "insensitive" as const } })) }, orderBy: { createdAt: "desc" }, take: 40, select: ITEM_SELECT });
  return rows.map(toItem(s.user.id, s.user.name, chans));
}

const UNREAD_CAP = 100;

/**
 * Unread messages per person across their (unmuted) conversations, for the top bar and the app icon badge.
 * Counted up to 100 per conversation so it stays fast however far behind someone is.
 */
async function badgeCounts(userIds: string[], teamChannels: boolean) {
  const rows = await db.$queryRaw<{ userId: string; n: bigint }[]>`
    SELECT cm."userId", SUM((SELECT COUNT(*) FROM (SELECT 1 FROM "ChatMessage" m
      WHERE m."channelId" = cm."channelId" AND m."createdAt" > cm."lastReadAt" AND m."userId" <> cm."userId" AND m."deletedAt" IS NULL LIMIT ${UNREAD_CAP}) x))::bigint AS n
    FROM "ChatMember" cm JOIN "ChatChannel" c ON c.id = cm."channelId" AND c."archivedAt" IS NULL
    WHERE cm."userId" IN (${Prisma.join(userIds)}) AND cm.muted = false AND (c.visibility <> 'team' OR c.kind = 'dm' OR ${teamChannels})
    GROUP BY cm."userId"`;
  return new Map(rows.map((r) => [r.userId, Number(r.n)]));
}

/** Unread messages for the badge on the top bar (muted conversations don't count). */
export async function unreadTotal(s: ChatSession, a: ChatAccess) {
  if (!a.allowed) return 0;
  const me = s.user.id;
  await joinTeamChannels(me, a);
  const n = await badgeCounts([me], a.teamChannels);
  return n.get(me) ?? 0;
}

export const MESSAGE_SELECT = {
  id: true, channelId: true, userId: true, body: true, createdAt: true, deletedAt: true, card: true, editedAt: true,
  user: { select: { name: true } }, attachments: { select: { id: true, mime: true, name: true } },
  reactions: { orderBy: { createdAt: "asc" }, select: { emoji: true, userId: true, user: { select: { name: true } } } },
  replyTo: { select: { id: true, userId: true, body: true, deletedAt: true, user: { select: { name: true } }, _count: { select: { attachments: true } } } },
} satisfies Prisma.ChatMessageSelect;
type MessageRow = Prisma.ChatMessageGetPayload<{ select: typeof MESSAGE_SELECT }>;

/** One emoji under a message and who picked it (first reaction first, like Slack). */
export type ChatReactionGroup = { emoji: string; users: { id: string; name: string }[] };
/** The message a reply answers, shown quoted above the reply. */
export type ChatReplyTo = { id: string; userId: string; userName: string; body: string; deleted: boolean };
export type ChatMsg = { id: string; userId: string; userName: string; body: string; at: string; deleted: boolean; files: { id: string; mime: string; name: string }[];
  reactions?: ChatReactionGroup[]; replyTo?: ChatReplyTo | null;
  /** The sender changed the text after sending (shows "(edited)"). */
  edited?: boolean;
  /** A styled card RyzeOS posted (e.g. a sale celebration); see src/lib/sale-celebration.ts. */
  card?: ChatCard | null };
export type ChatCard = SaleCard | ReviewCard;
/** Reactions grouped by emoji, in the order each emoji was first used. */
export function groupReactions(rows: { emoji: string; userId: string; user: { name: string } }[]): ChatReactionGroup[] {
  const by = new Map<string, ChatReactionGroup>();
  for (const r of rows) {
    const g = by.get(r.emoji) ?? { emoji: r.emoji, users: [] };
    g.users.push({ id: r.userId, name: r.user.name });
    by.set(r.emoji, g);
  }
  return [...by.values()];
}
const replyPreview = (r: MessageRow["replyTo"]): ChatReplyTo | null => !r ? null : {
  id: r.id, userId: r.userId, userName: r.user.name, deleted: !!r.deletedAt,
  body: r.deletedAt ? "" : (GIF_BODY.test(r.body.trim()) ? "GIF" : r.body.trim() || (r._count.attachments ? "📷 Photo" : "")).slice(0, 200) };
export const toMsg = (m: MessageRow): ChatMsg => ({ id: m.id, userId: m.userId, userName: m.user.name, body: m.deletedAt ? "" : m.body, at: m.createdAt.toISOString(),
  deleted: !!m.deletedAt, files: m.deletedAt ? [] : m.attachments, card: m.deletedAt || !m.card ? null : (m.card as unknown as ChatCard),
  edited: !m.deletedAt && !m.card && !!m.editedAt,
  reactions: m.deletedAt ? [] : groupReactions(m.reactions), replyTo: m.deletedAt ? null : replyPreview(m.replyTo) });

export const PAGE = 50;

/** The newest messages, or the ones before `before` (oldest first). */
export async function history(channelId: string, before?: Date) {
  const rows = await db.chatMessage.findMany({ where: { channelId, ...(before ? { createdAt: { lt: before } } : {}) },
    orderBy: { createdAt: "desc" }, take: PAGE + 1, select: MESSAGE_SELECT });
  return { messages: rows.slice(0, PAGE).reverse().map(toMsg), more: rows.length > PAGE };
}

/** Everything after `after`, plus messages deleted or changed since then (so everyone sees it). */
export async function since(channelId: string, after: Date) {
  const rows = await db.chatMessage.findMany({ where: { channelId, OR: [{ createdAt: { gt: after } }, { deletedAt: { gt: after } }, { editedAt: { gt: after } }, { reactedAt: { gt: after } }] },
    orderBy: { createdAt: "asc" }, take: 200, select: MESSAGE_SELECT });
  return rows.map(toMsg);
}

export async function markRead(channelId: string, userId: string) {
  await db.chatMember.updateMany({ where: { channelId, userId }, data: { lastReadAt: new Date() } });
}

/** A DM with these people (plus me), created the first time. */
export async function dmWith(meId: string, userIds: string[]) {
  const ids = [...new Set([meId, ...userIds])].sort();
  if (ids.length < 2) throw new Error("Pick someone to message.");
  if (ids.length > 9) throw new Error("A group message can have up to 8 other people. Make a channel instead.");
  const people = await db.user.count({ where: { id: { in: ids }, active: true, deletedAt: null } });
  if (people !== ids.length) throw new Error("One of those people can't be messaged.");
  const dmKey = ids.join(":");
  const found = await db.chatChannel.findUnique({ where: { dmKey } });
  if (found) return found;
  return db.chatChannel.create({ data: { kind: "dm", dmKey, visibility: "private", createdById: meId,
    members: { create: ids.map((userId) => ({ userId })) } } });
}

/** Channel names look like Slack's: lowercase, dashes, no spaces. */
export const cleanName = (raw: string) => raw.trim().toLowerCase().replace(/^#/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

/** A message that's only a GIPHY link (the GIF button) shows as the GIF. Same rule as components/chat/gif.tsx. */
export const GIF_BODY = /^https:\/\/(media\d*|i)\.giphy\.com\/\S+\.(gif|webp)$/i;

export const MAX_FILES = 10;
export const MAX_UPLOAD = 5_500_000; // Netlify takes about 6 MB per request
export const MAX_BODY = 4000;

/** Saves a message (and its photos), then notifies everyone else in the conversation who isn't looking at it. */
export async function sendMessage(s: ChatSession, ch: OpenChannel, body: string, files: File[], extra?: { card: ChatCard; refKey: string }, replyToId?: string | null) {
  const text = body.trim().slice(0, MAX_BODY);
  const real = files.filter((f) => f.size > 0);
  if (!text && !real.length) throw new Error("Type a message or add a photo.");
  if (real.length > MAX_FILES) throw new Error(`Up to ${MAX_FILES} photos at a time.`);
  if (real.reduce((n, f) => n + f.size, 0) > MAX_UPLOAD) throw new Error("Those photos are too big to send together. Send fewer at a time.");
  const attachments = await Promise.all(real.map(async (f) => ({ name: (f.name || "photo").slice(0, 120), mime: f.type || "application/octet-stream", size: f.size, data: Buffer.from(await f.arrayBuffer()) })));
  // A reply only points at a message in the same conversation.
  const replyTo = replyToId ? await db.chatMessage.findFirst({ where: { id: replyToId, channelId: ch.id, deletedAt: null }, select: { id: true } }) : null;
  const now = new Date();
  const [msg] = await db.$transaction([
    db.chatMessage.create({ data: { channelId: ch.id, userId: s.user.id, body: text, createdAt: now, attachments: { create: attachments }, ...(replyTo ? { replyToId: replyTo.id } : {}),
      ...(extra ? { card: extra.card as unknown as Prisma.InputJsonValue, refKey: extra.refKey } : {}) }, select: MESSAGE_SELECT }),
    db.chatChannel.update({ where: { id: ch.id }, data: { lastMessageAt: now } }),
    db.chatMember.updateMany({ where: { channelId: ch.id, userId: s.user.id }, data: { lastReadAt: now } }),
  ]);
  await notify(s, ch, text, real.length).catch((e) => console.error("chat notify failed", e));
  return toMsg(msg);
}

async function notify(s: ChatSession, ch: OpenChannel, text: string, photos: number) {
  const { pushTo, logPush, logReport } = await import("./push");
  const watching = new Date(Date.now() - 20_000); // looking at it right now (the screen marks it read every few seconds)
  const crewSees = ch.kind !== "channel" || ch.visibility !== "team" || (await getSetting("messages.fieldCrew")) === "all";
  const first = s.user.name;
  const title = ch.kind === "dm" ? (ch.members.length > 2 ? `${first} (group)` : first) : `#${ch.name}`;
  const logTitle = ch.kind === "dm" ? `DM from ${first}` : `${first} in #${ch.name}`;
  // Why each person is skipped, for the alert log (so "my phone didn't buzz" has an answer).
  const skipped: { userId: string; why: string }[] = [];
  const to: string[] = [];
  for (const m of ch.members) {
    if (m.userId === s.user.id || !m.user.active || m.user.deletedAt) continue;
    // A muted conversation still alerts someone who is @mentioned in it (like Slack).
    if (m.muted && !mentions(text, m.user.name)) skipped.push({ userId: m.userId, why: "Skipped: conversation is muted" });
    else if (m.lastReadAt >= watching) skipped.push({ userId: m.userId, why: "Skipped: had this conversation open on a screen in the last 20 seconds" });
    else if (!crewSees && CREW_ROLES.includes(m.user.role.key)) continue;
    else to.push(m.userId);
  }
  // People who blocked the sender don't get alerts from them.
  const blockers = new Set((await db.chatBlock.findMany({ where: { blockedId: s.user.id, userId: { in: to } }, select: { userId: true } })).map((b) => b.userId));
  if (blockers.size) to.splice(0, to.length, ...to.filter((id) => !blockers.has(id)));
  // Only DMs and @mentions are logged one by one: a busy team channel would fill the log for everyone.
  const logged = (id: string) => ch.kind === "dm" || mentions(text, ch.members.find((m) => m.userId === id)?.user.name ?? "");
  await logPush(skipped.filter((x) => logged(x.userId)).map((x) => ({ userId: x.userId, kind: "chat", title: logTitle, result: x.why, ok: false })));
  if (!to.length) return;
  const badge = await badgeCounts(to, true);
  const what = (GIF_BODY.test(text) ? "sent a GIF" : text) || (photos > 1 ? `📷 ${photos} photos` : "📷 Photo");
  const report = await pushTo(to, (userId) => ({ title, body: ch.kind === "dm" && ch.members.length <= 2 ? what : `${first}: ${what}`, url: `/messages/${ch.id}`, tag: ch.id, badge: badge.get(userId) ?? 1 }));
  await logReport(to.filter(logged), "chat", logTitle, report);
}

