"use server";
/** Settings › AI agents (Owner only): master switch, who may connect, masking, log retention, disconnecting. */
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { getMcpConfig, revokeAll, revokeGrant, saveMcpConfig } from "@/lib/mcp/oauth";
import { ROLES_ALLOWED } from "@/lib/mcp/core";

async function owner() {
  const s = await requireAccess("settings", "edit");
  if (s.user.role.key !== "owner") redirect("/settings");
  return s;
}
const PATH = "/settings/ai-agents";

export async function saveAgentSettingsAction(formData: FormData) {
  const s = await owner();
  const before = await getMcpConfig();
  const ids = formData.getAll("user").map(String);
  // Only real, active people in an allowed role (the Owner, for now) can be on the list.
  const real = (await db.user.findMany({ where: { id: { in: ids }, active: true, deletedAt: null, role: { key: { in: ROLES_ALLOWED } } }, select: { id: true } })).map((u) => u.id);
  const cfg = { enabled: formData.get("enabled") === "on", allowedUserIds: real, showContact: formData.get("showContact") === "on",
    showNotes: formData.get("showNotes") === "on", logRetentionDays: Number(formData.get("logRetentionDays") ?? 90) };
  await saveMcpConfig(cfg, s.user.id);
  await audit(s.user.id, "setting", "mcp.config", "update", { before, after: cfg });
  // Taking someone off the list ends their connections now, not at their next call.
  const dropped = before.allowedUserIds.filter((id) => !real.includes(id));
  if (dropped.length) for (const g of await db.externalGrant.findMany({ where: { userId: { in: dropped }, revokedAt: null }, select: { id: true } })) await revokeGrant(g.id, "by_owner", s.user.id);
  revalidatePath(PATH);
  redirect(`${PATH}?saved=1`);
}

export async function revokeGrantAction(formData: FormData) {
  const s = await owner();
  await revokeGrant(String(formData.get("grantId") ?? ""), "by_owner", s.user.id);
  revalidatePath(PATH);
}

/** Emergency stop: switch off and end every connection. */
export async function stopEverythingAction() {
  const s = await owner();
  const cfg = await getMcpConfig();
  await saveMcpConfig({ ...cfg, enabled: false }, s.user.id);
  const n = await revokeAll("switched_off", s.user.id);
  await audit(s.user.id, "setting", "mcp.config", "stop_all", { connectionsEnded: n });
  revalidatePath(PATH);
  redirect(`${PATH}?stopped=${n}`);
}
