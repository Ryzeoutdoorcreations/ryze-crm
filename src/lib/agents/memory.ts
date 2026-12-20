import "server-only";
/**
 * Agent memory and feedback (David 2026-12-19). Only a person (the Owner) creates, edits or deletes a memory; agents
 * never change their own instructions or company policy. Every change keeps a version row (who, when, what it said).
 * Permanent memories are followed on every run; temporary ones until their expiry date.
 */
import { db } from "../db";
import { audit } from "../audit";
import { agentDefault } from "./core";

export const MEMORY_MAX = 500;
export type MemoryInput = { text: string; kind: "permanent" | "temporary"; expiresAt: Date | null };

/** Clean what the form sent. Temporary memories need a future date; permanent ones never expire. */
export function cleanMemory(raw: { text?: unknown; kind?: unknown; expires?: unknown }, now = new Date()): MemoryInput | { error: string } {
  const text = String(raw.text ?? "").trim().replace(/\s+/g, " ").slice(0, MEMORY_MAX);
  if (text.length < 3) return { error: "Write what the agent should remember." };
  const kind = raw.kind === "temporary" ? "temporary" : "permanent";
  if (kind === "permanent") return { text, kind, expiresAt: null };
  const day = String(raw.expires ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: "Pick the date a temporary memory ends." };
  const expiresAt = new Date(`${day}T23:59:59-07:00`); // end of that day in Arizona
  if (!(expiresAt > now)) return { error: "The end date must be in the future." };
  return { text, kind, expiresAt };
}

export async function addMemory(agentKey: string, m: MemoryInput, userId: string | null, source: "manual" | "feedback" = "manual") {
  if (!agentDefault(agentKey)) throw new Error("Unknown agent");
  const row = await db.agentMemory.create({ data: { agentKey, ...m, source, createdById: userId,
    versions: { create: { action: "create", text: m.text, kind: m.kind, expiresAt: m.expiresAt, byId: userId } } } });
  await audit(userId, "agent_memory", row.id, "create", { agentKey, kind: m.kind, source });
  return row;
}

export async function editMemory(id: string, m: MemoryInput, userId: string | null) {
  const row = await db.agentMemory.update({ where: { id }, data: { ...m, versions: { create: { action: "edit", text: m.text, kind: m.kind, expiresAt: m.expiresAt, byId: userId } } } });
  await audit(userId, "agent_memory", id, "edit", { kind: m.kind });
  return row;
}

export async function setMemoryActive(id: string, active: boolean, userId: string | null) {
  const cur = await db.agentMemory.findUniqueOrThrow({ where: { id } });
  const row = await db.agentMemory.update({ where: { id }, data: { active, versions: { create: { action: active ? "restore" : "delete", text: cur.text, kind: cur.kind, expiresAt: cur.expiresAt, byId: userId } } } });
  await audit(userId, "agent_memory", id, active ? "restore" : "delete");
  return row;
}

/** Put an older wording back (it becomes a new version, so nothing is lost). */
export async function revertMemory(id: string, versionId: string, userId: string | null) {
  const v = await db.agentMemoryVersion.findFirstOrThrow({ where: { id: versionId, memoryId: id } });
  return editMemory(id, { text: v.text, kind: v.kind === "temporary" ? "temporary" : "permanent", expiresAt: v.expiresAt }, userId);
}

/**
 * 👍 or 👎 on one report line, with an optional reason. Saving again replaces it. With makeRule, the Owner turns the
 * correction into a memory (permanent, or temporary until a date): that is his approval of the behaviour change.
 */
export async function giveFeedback(input: { reportId: string; itemIndex: number; verdict: "up" | "down"; note: string; rule?: MemoryInput | null }, userId: string | null) {
  const report = await db.agentReport.findUniqueOrThrow({ where: { id: input.reportId } });
  const items = report.items as { text: string }[];
  const item = items[input.itemIndex];
  if (!item) throw new Error("That report line doesn't exist.");
  const note = input.note.trim().slice(0, 1000);
  let memoryId: string | null = null;
  if (input.rule) memoryId = (await addMemory(report.agentKey, input.rule, userId, "feedback")).id;
  const fb = await db.agentFeedback.upsert({
    where: { reportId_itemIndex: { reportId: report.id, itemIndex: input.itemIndex } },
    create: { agentKey: report.agentKey, reportId: report.id, itemIndex: input.itemIndex, itemText: item.text, verdict: input.verdict, note, memoryId, createdById: userId },
    update: { verdict: input.verdict, note, ...(memoryId ? { memoryId } : {}) },
  });
  await audit(userId, "agent_feedback", fb.id, "save", { agentKey: report.agentKey, verdict: input.verdict, rule: !!memoryId });
  return fb;
}
