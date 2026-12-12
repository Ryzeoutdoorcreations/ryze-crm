"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { ALERTS, alertOptions, choiceFor, normalizeAlertRoles, type AlertRoleConfig } from "@/lib/alert-types";
import { ALERT_ROLES_KEY, alertRoleConfig } from "@/lib/notifications";

/** Owners/Admins (Settings) and Office Staff (who can manage automations) pick which notifications each role gets. */
export async function requireNotificationsAdmin() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!can(s.perms, "settings") && !can(s.perms, "automations")) redirect("/");
  return { session: s, canEdit: can(s.perms, "settings", "edit") || can(s.perms, "automations", "edit") };
}

const back = (role: string, msg: string, ok = true): never =>
  redirect(`/settings/notifications?role=${encodeURIComponent(role)}&${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);

/** Saves one role's choices (the other roles' choices stay as they are). */
export async function saveRoleNotifications(f: FormData) {
  const { session, canEdit } = await requireNotificationsAdmin();
  const roleKey = String(f.get("role") ?? "");
  const role = await db.role.findUnique({ where: { key: roleKey }, select: { key: true, name: true } });
  if (!role) back(roleKey, "That role isn't there anymore.", false);
  if (!canEdit) back(roleKey, "You can look at these, but not change them.", false);
  const before = await alertRoleConfig();
  const next: AlertRoleConfig = structuredClone(before);
  for (const a of ALERTS) {
    const v = String(f.get(a.key) ?? "");
    if (!alertOptions(a.mode).some((o) => o.value === v)) continue;
    // Only rows that were changed on screen, so saving one row never changes how the others behave.
    if (v === choiceFor(before, a.key, role!.key)) continue;
    next[a.key] = { ...(next[a.key] ?? {}), [role!.key]: v as "off" | "own" | "all" };
  }
  const value = normalizeAlertRoles(next);
  await db.setting.upsert({ where: { key: ALERT_ROLES_KEY }, update: { value, updatedById: session.user.id }, create: { key: ALERT_ROLES_KEY, value, updatedById: session.user.id } });
  await audit(session.user.id, "setting", ALERT_ROLES_KEY, "update", { role: role!.key, before, after: value });
  revalidatePath("/settings/notifications");
  back(role!.key, `Saved. ${role!.name} gets these notifications from now on.`);
}

/** Puts one role back to how RyzeOS works out of the box. */
export async function resetRoleNotifications(f: FormData) {
  const { session, canEdit } = await requireNotificationsAdmin();
  const roleKey = String(f.get("role") ?? "");
  if (!canEdit) back(roleKey, "You can look at these, but not change them.", false);
  const before = await alertRoleConfig();
  const next: AlertRoleConfig = {};
  for (const [k, roles] of Object.entries(before)) {
    const { [roleKey]: _drop, ...rest } = roles ?? {};
    void _drop;
    if (Object.keys(rest).length) next[k as keyof AlertRoleConfig] = rest;
  }
  await db.setting.upsert({ where: { key: ALERT_ROLES_KEY }, update: { value: next, updatedById: session.user.id }, create: { key: ALERT_ROLES_KEY, value: next, updatedById: session.user.id } });
  await audit(session.user.id, "setting", ALERT_ROLES_KEY, "reset_role", { role: roleKey, before, after: next });
  revalidatePath("/settings/notifications");
  back(roleKey, "Back to the normal notifications for this role.");
}
