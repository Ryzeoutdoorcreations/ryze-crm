"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { setSetting } from "@/lib/settings";
import { requireCommandCenter } from "@/lib/command-center/access";
import { takeSnapshot } from "@/lib/command-center/metrics";
import { runChecks } from "@/lib/command-center/alerts";
import { parseTarget, settableMonths, TARGETS } from "@/lib/command-center/core";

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

/**
 * Save one month's targets, company and per rep. They hold from that month on, until a later month has its own; earlier
 * months are untouched. A blank box means no target from that month on.
 */
export async function saveTargetsAction(formData: FormData) {
  const { user } = await requireCommandCenter();
  const month = String(formData.get("month") ?? "");
  // A page left open past the end of the month would otherwise rewrite a month that is over.
  if (!settableMonths().includes(month)) redirect("/command-center/targets?closed=1");
  const reps = new Set((await db.user.findMany({ where: { active: true, role: { key: "sales_rep" } }, select: { id: true } })).map((u) => u.id));
  const changes: Record<string, number | null> = {};
  const rows: { month: string; key: string; userId: string; value: number | null; updatedById: string }[] = [];
  for (const [name, raw] of formData.entries()) {
    const m = /^t:([a-z_]+):(.*)$/.exec(name);
    if (!m) continue;
    const def = TARGETS.find((t) => t.key === m[1]);
    const userId = m[2];
    if (!def || (userId && (!def.perRep || !reps.has(userId)))) continue;
    const value = parseTarget(raw, def.unit);
    rows.push({ month, key: def.key, userId, value, updatedById: user.id });
    changes[`${def.key}${userId ? `:${userId}` : ""}`] = value;
  }
  await db.$transaction(rows.map(({ month, key, userId, value, updatedById }) => db.monthTarget.upsert({
    where: { month_key_userId: { month, key, userId } }, create: { month, key, userId, value, updatedById }, update: { value, updatedById } })));
  await audit(user.id, "company_target", month, "update", changes);
  revalidatePath("/command-center");
  redirect(`/command-center/targets?month=${month}&saved=1`);
}
