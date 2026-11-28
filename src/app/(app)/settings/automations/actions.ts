"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAccess } from "@/lib/auth";
import { runAutomations } from "@/lib/automations";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (msg: string, ok = false) => redirect(`/settings/automations?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);

export async function addRule(f: FormData) {
  const { user } = await requireAccess("automations", "edit");
  const fromStageId = str(f, "fromStageId"), toStageId = str(f, "toStageId");
  const amount = Number(str(f, "amount")), unit = str(f, "unit") === "days" ? 24 : 1;
  const hours = Math.round(amount * unit);
  if (!fromStageId || !toStageId) back("Pick both stages.");
  if (fromStageId === toStageId) back("Pick a different stage to move to.");
  if (!(hours >= 1 && hours <= 24 * 365)) back("Enter how long to wait (at least 1 hour).");
  const stages = await db.pipelineStage.findMany({ where: { id: { in: [fromStageId, toStageId] }, pipeline: "SALES" } });
  if (stages.length !== 2) back("Pick sales stages.");
  const name = str(f, "name") || `${stages.find((s) => s.id === fromStageId)!.name}, no activity for ${amount} ${unit === 24 ? "days" : "hours"} → ${stages.find((s) => s.id === toStageId)!.name}`;
  const rule = await db.automationRule.create({ data: { name, fromStageId, toStageId, hours } });
  await audit(user.id, "automation", rule.id, "create", { fromStageId, toStageId, hours });
  revalidatePath("/settings/automations");
  back("Automation added. It runs every hour.", true);
}

export async function updateRule(f: FormData) {
  const { user } = await requireAccess("automations", "edit");
  const id = str(f, "ruleId"), op = str(f, "op");
  if (op === "delete") await db.automationRule.delete({ where: { id } });
  else if (op === "pause" || op === "resume") await db.automationRule.update({ where: { id }, data: { active: op === "resume" } });
  else return;
  await audit(user.id, "automation", id, op);
  revalidatePath("/settings/automations");
  back(op === "delete" ? "Automation deleted." : op === "pause" ? "Automation paused." : "Automation turned back on.", true);
}

export async function runNow() {
  const { user } = await requireAccess("automations", "edit");
  const res = await runAutomations(user.id);
  const moved = res.reduce((s, r) => s + r.moved, 0);
  revalidatePath("/settings/automations"); revalidatePath("/pipeline");
  back(moved ? `Moved ${moved} deal${moved === 1 ? "" : "s"}.` : "Ran. No deals needed moving.", true);
}
