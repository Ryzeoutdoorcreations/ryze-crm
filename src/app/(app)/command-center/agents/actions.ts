"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { setSetting } from "@/lib/settings";
import { requireCommandCenter } from "@/lib/command-center/access";
import { agentDefault, AGENTS_CAN_ENABLE, effectiveLevel, MODELS, type AgentKey } from "@/lib/agents/core";
import { ensureAgents, runAgent } from "@/lib/agents/runner";
import { startBackgroundRun } from "@/lib/agents/worker";
import { addMemory, cleanMemory, editMemory, giveFeedback, revertMemory, setMemoryActive } from "@/lib/agents/memory";

const num = (v: FormDataEntryValue | null, min: number, max: number) => {
  const s = String(v ?? "").replace(/[$,\s]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
};
const agentKey = (formData: FormData) => { const k = String(formData.get("key") ?? ""); return agentDefault(k) ? (k as AgentKey) : null; };
const back = (key: string, q = "") => { revalidatePath(`/command-center/agents/${key}`); redirect(`/command-center/agents/${key}${q}`); };

/** Free mock preview: real verified facts, a report written by fixed code (no AI, no cost). */
export async function previewAction(formData: FormData) {
  const { user } = await requireCommandCenter();
  const key = agentKey(formData);
  if (!key) return;
  const r = await runAgent(key, { trigger: "preview", userId: user.id });
  back(key, `?run=${r.runId}`);
}

/** Real Claude report now, within the monthly limit. Runs in the background worker on Netlify (in-process locally). */
export async function runNowAction(formData: FormData) {
  const { user } = await requireCommandCenter();
  const key = agentKey(formData);
  if (!key) return;
  if (await startBackgroundRun(key, "manual", user.id)) back(key, "?started=1");
  const r = await runAgent(key, { trigger: "manual", userId: user.id });
  back(key, `?run=${r.runId}`);
}

/** Save an agent's settings. Levels 3 and 4 aren't built, so the level is capped at 2. */
export async function saveAgentAction(formData: FormData) {
  const { user } = await requireCommandCenter();
  const key = agentKey(formData);
  if (!key) return;
  await ensureAgents();
  const before = (await db.agent.findUnique({ where: { key } }))!;
  const model = String(formData.get("model") ?? "");
  const data = {
    enabled: AGENTS_CAN_ENABLE && formData.get("enabled") === "on",
    schedule: formData.get("schedule") === "daily_6am" ? "daily_6am" : null,
    authorityLevel: effectiveLevel(Number(formData.get("level") ?? before.authorityLevel)),
    model: MODELS.includes(model) ? model : before.model,
    monthlyBudgetUsd: num(formData.get("budget"), 0, 1000) ?? 0,
    maxOutputTokens: Math.round(num(formData.get("maxOut"), 200, 16000) ?? before.maxOutputTokens),
    maxInputTokens: Math.round(num(formData.get("maxIn"), 1000, 200000) ?? before.maxInputTokens),
    instructions: String(formData.get("instructions") ?? "").slice(0, 2000),
    updatedById: user.id,
  };
  await db.agent.update({ where: { key }, data });
  await audit(user.id, "agent", key, "update", { ...data, instructions: data.instructions ? `${data.instructions.length} chars` : "" });
  back(key, "?saved=1");
}

/** Monthly limit for all agents together: a hard cap (separate from Onyx's limit in Settings > AI assistant). */
export async function saveCompanyBudgetAction(formData: FormData) {
  const { user } = await requireCommandCenter();
  const v = num(formData.get("budget"), 0, 5000) ?? 0;
  await setSetting("agents.monthlyBudget", v, user.id);
  await audit(user.id, "setting", "agents.monthlyBudget", "update", { value: v });
  revalidatePath("/command-center/agents");
  redirect("/command-center/agents?saved=1");
}

export async function addMemoryAction(formData: FormData) {
  const { user } = await requireCommandCenter();
  const key = agentKey(formData);
  if (!key) return;
  const m = cleanMemory({ text: formData.get("text"), kind: formData.get("kind"), expires: formData.get("expires") });
  if ("error" in m) back(key, `?memError=${encodeURIComponent(m.error)}#memory`);
  else await addMemory(key, m, user.id);
  back(key, "?memSaved=1#memory");
}

export async function editMemoryAction(formData: FormData) {
  const { user } = await requireCommandCenter();
  const key = agentKey(formData);
  const id = String(formData.get("id") ?? "");
  if (!key || !id) return;
  const op = String(formData.get("op") ?? "save");
  if (op === "delete") await setMemoryActive(id, false, user.id);
  else if (op === "restore") await setMemoryActive(id, true, user.id);
  else if (op === "revert") await revertMemory(id, String(formData.get("versionId") ?? ""), user.id);
  else {
    const m = cleanMemory({ text: formData.get("text"), kind: formData.get("kind"), expires: formData.get("expires") });
    if ("error" in m) back(key, `?memError=${encodeURIComponent(m.error)}#memory`);
    else await editMemory(id, m, user.id);
  }
  back(key, "?memSaved=1#memory");
}

/** 👍/👎 on a report line, optional reason, optional "make this a rule" (permanent or until a date). */
export async function feedbackAction(formData: FormData) {
  const { user } = await requireCommandCenter();
  const key = agentKey(formData);
  if (!key) return;
  const verdict = formData.get("verdict") === "up" ? "up" : "down";
  const note = String(formData.get("note") ?? "");
  let rule = null;
  if (formData.get("makeRule") === "on") {
    const m = cleanMemory({ text: formData.get("ruletext") || note, kind: formData.get("rulekind"), expires: formData.get("ruleexpires") });
    if ("error" in m) back(key, `?fbError=${encodeURIComponent(m.error)}#report`);
    else rule = m;
  }
  await giveFeedback({ reportId: String(formData.get("reportId") ?? ""), itemIndex: Number(formData.get("itemIndex") ?? -1), verdict, note, rule }, user.id);
  back(key, `?fbSaved=1#report`);
}
