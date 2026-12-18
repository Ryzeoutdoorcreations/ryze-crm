"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { setSetting } from "@/lib/settings";
import { requireCommandCenter } from "@/lib/command-center/access";
import { takeSnapshot } from "@/lib/command-center/metrics";
import { runChecks } from "@/lib/command-center/alerts";
import { parseTarget, TARGETS } from "@/lib/command-center/core";

/** Refresh numbers now: a verified snapshot plus the rule checks. No AI, no notifications. */
export async function refreshAction() {
  const { user } = await requireCommandCenter();
  const snap = await takeSnapshot(user.id);
  const checks = await runChecks(user.id);
  revalidatePath("/command-center");
  redirect(`/command-center?refreshed=${snap.changed ? "new" : "same"}&found=${checks.found}&resolved=${checks.resolved}`);
}

/** The red emergency switch. Stops every AI agent (none run yet in phase 1); Onyx keeps working. */
export async function stopAllAction(formData: FormData) {
  const { user } = await requireCommandCenter();
  const stop = formData.get("stop") === "1" ? 1 : 0;
  await setSetting("agents.stopAll", stop, user.id);
  await audit(user.id, "setting", "agents.stopAll", "update", { stopAll: stop });
  revalidatePath("/command-center");
}

/** Hide an alert the Owner has dealt with or doesn't care about (it won't come back unless dismissed is undone). */
export async function alertStatusAction(formData: FormData) {
  const { user } = await requireCommandCenter();
  const id = String(formData.get("id") ?? "");
  const status = formData.get("status") === "open" ? "open" : "dismissed";
  await db.businessAlert.update({ where: { id }, data: status === "dismissed" ? { status, resolvedAt: new Date(), resolvedById: user.id } : { status, resolvedAt: null, resolvedById: null } });
  await audit(user.id, "business_alert", id, status === "dismissed" ? "dismiss" : "reopen");
  revalidatePath("/command-center");
}

/** Save company targets (and per-rep ones). A blank box clears that target. */
export async function saveTargetsAction(formData: FormData) {
  const { user } = await requireCommandCenter();
  const reps = new Set((await db.user.findMany({ where: { active: true, role: { key: "sales_rep" } }, select: { id: true } })).map((u) => u.id));
  const changes: Record<string, number | null> = {};
  for (const [name, raw] of formData.entries()) {
    const m = /^t:([a-z_]+):(.*)$/.exec(name);
    if (!m) continue;
    const def = TARGETS.find((t) => t.key === m[1]);
    const userId = m[2];
    if (!def || (userId && (!def.perRep || !reps.has(userId)))) continue;
    const value = parseTarget(raw, def.unit);
    const where = { key_userId: { key: def.key, userId } };
    if (value == null) await db.companyTarget.deleteMany({ where: { key: def.key, userId } });
    else await db.companyTarget.upsert({ where, create: { key: def.key, userId, value, updatedById: user.id }, update: { value, updatedById: user.id } });
    changes[`${def.key}${userId ? `:${userId}` : ""}`] = value;
  }
  await audit(user.id, "company_target", "all", "update", changes);
  revalidatePath("/command-center");
  redirect("/command-center/targets?saved=1");
}
