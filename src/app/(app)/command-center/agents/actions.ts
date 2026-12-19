"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { setSetting } from "@/lib/settings";
import { requireCommandCenter } from "@/lib/command-center/access";
import { agentDefault, AGENTS_CAN_ENABLE, MODELS, type AgentKey } from "@/lib/agents/core";
import { ensureAgents, runAgent } from "@/lib/agents/runner";

const num = (v: FormDataEntryValue | null, min: number, max: number) => { const n = Number(String(v ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null; };

/** Free mock preview: real verified facts, a report written by fixed code (no AI, no cost, nothing sent). */
export async function previewAction(formData: FormData) {
  const { user } = await requireCommandCenter();
  const key = String(formData.get("key") ?? "");
  if (!agentDefault(key)) return;
  const r = await runAgent(key as AgentKey, { trigger: "preview", userId: user.id });
  revalidatePath(`/command-center/agents/${key}`);
  redirect(`/command-center/agents/${key}?run=${r.runId}`);
}

/** Save an agent's settings. "On" can't be saved in this build (AGENTS_CAN_ENABLE is false); schedules stay off. */
export async function saveAgentAction(formData: FormData) {
  const { user } = await requireCommandCenter();
  const key = String(formData.get("key") ?? "");
  if (!agentDefault(key)) return;
  await ensureAgents();
  const before = await db.agent.findUnique({ where: { key } });
  const model = String(formData.get("model") ?? "");
  const data = {
    enabled: AGENTS_CAN_ENABLE && formData.get("enabled") === "on",
    model: MODELS.includes(model) ? model : before!.model,
    monthlyBudgetUsd: num(formData.get("budget"), 0, 1000) ?? before!.monthlyBudgetUsd,
    maxOutputTokens: Math.round(num(formData.get("maxOut"), 200, 16000) ?? before!.maxOutputTokens),
    maxInputTokens: Math.round(num(formData.get("maxIn"), 1000, 200000) ?? before!.maxInputTokens),
    instructions: String(formData.get("instructions") ?? "").slice(0, 2000),
    schedule: null,
    updatedById: user.id,
  };
  await db.agent.update({ where: { key }, data });
  await audit(user.id, "agent", key, "update", { ...data, instructions: data.instructions ? `${data.instructions.length} chars` : "" });
  revalidatePath(`/command-center/agents/${key}`);
  redirect(`/command-center/agents/${key}?saved=1`);
}

/** Company-wide monthly limit for all agents together (separate from Onyx's limit in Settings > AI assistant). */
export async function saveCompanyBudgetAction(formData: FormData) {
  const { user } = await requireCommandCenter();
  const v = num(formData.get("budget"), 0, 5000) ?? 0;
  await setSetting("agents.monthlyBudget", v, user.id);
  await audit(user.id, "setting", "agents.monthlyBudget", "update", { value: v });
  revalidatePath("/command-center/agents");
  redirect("/command-center/agents?saved=1");
}
