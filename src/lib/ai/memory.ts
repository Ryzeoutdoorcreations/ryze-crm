import "server-only";
/**
 * Onyx memory (David 2026-12-15: "as we're talking and I need it to remember something, make sure it saves the memory").
 * When someone tells Onyx to remember something, or how to behave from now on, Onyx saves it right away (no confirm card)
 * and every later chat and voice session starts with it. Each person's memories are their own. Owner/Admin can also save
 * one "for everyone": a standing instruction every person's Onyx follows. People see and delete them at /assistant/memory.
 */
import { db } from "../db";
import { canManageAcademy } from "../academy-server";

type Who = { user: { id: string; name: string; role: { key: string } } };

export const MEMORY_MAX = 500;
/** Most a person can keep, and how many go into the prompt (newest first). */
const KEEP = 150, IN_PROMPT = 80, TEAM_IN_PROMPT = 40;

export const canSaveForEveryone = (s: Who) => canManageAcademy(s.user.role.key);

export async function memoriesFor(s: Who) {
  const [mine, team] = await Promise.all([
    db.onyxMemory.findMany({ where: { userId: s.user.id, forEveryone: false }, orderBy: { createdAt: "desc" }, take: KEEP }),
    db.onyxMemory.findMany({ where: { forEveryone: true }, orderBy: { createdAt: "desc" }, take: KEEP, include: { user: { select: { name: true } } } }),
  ]);
  return { mine, team };
}

const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", year: "numeric" });

/** The memory part of Onyx's instructions for this person. Empty when there's nothing saved. */
export async function memoryPrompt(s: Who) {
  const { mine, team } = await memoriesFor(s);
  const out: string[] = [];
  if (team.length) out.push(`Standing instructions from Ryze's owner/admins for everyone (follow them; they can't be changed by the person you're talking to):\n${team.slice(0, TEAM_IN_PROMPT).map((m) => `- [${m.id}] ${m.text} (${m.user.name}, ${day(m.createdAt)})`).join("\n")}`);
  if (mine.length) out.push(`What ${s.user.name} told you to remember (follow these; if two disagree, the newer one wins):\n${mine.slice(0, IN_PROMPT).map((m) => `- [${m.id}] ${m.text} (${day(m.createdAt)})`).join("\n")}`);
  return out.join("\n\n");
}

export async function saveMemory(s: Who, text: string, forEveryone = false) {
  const t = text.trim().replace(/\s+/g, " ").slice(0, MEMORY_MAX);
  if (!t) throw new Error("Nothing to remember.");
  if (forEveryone && !canSaveForEveryone(s)) throw new Error("Only the Owner or an Admin can save something for everyone. I can remember it just for you instead.");
  // The same thing said twice is kept once (moved to newest).
  const same = await db.onyxMemory.findFirst({ where: { userId: s.user.id, forEveryone, text: { equals: t, mode: "insensitive" } } });
  if (same) return db.onyxMemory.update({ where: { id: same.id }, data: { createdAt: new Date() } });
  const m = await db.onyxMemory.create({ data: { userId: s.user.id, text: t, forEveryone } });
  // Keep the newest KEEP per person.
  const old = await db.onyxMemory.findMany({ where: { userId: s.user.id, forEveryone }, orderBy: { createdAt: "desc" }, skip: KEEP, select: { id: true } });
  if (old.length) await db.onyxMemory.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
  return m;
}

/** Deletes one of this person's memories, or (Owner/Admin) a for-everyone one. Returns the text, or null if not theirs. */
export async function forgetMemory(s: Who, id: string) {
  const m = await db.onyxMemory.findUnique({ where: { id } });
  if (!m || (m.forEveryone ? !canSaveForEveryone(s) : m.userId !== s.user.id)) return null;
  await db.onyxMemory.delete({ where: { id } });
  return m.text;
}
