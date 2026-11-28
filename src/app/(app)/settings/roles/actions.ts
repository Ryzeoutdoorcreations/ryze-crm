"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAccess } from "@/lib/auth";
import { ACTIONS, MODULES, type Action, type PermissionMap } from "@/lib/permissions";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (key: string, msg: string, ok = false) => redirect(`/settings/roles?role=${encodeURIComponent(key)}&${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);

export async function saveRolePermissions(f: FormData) {
  const { user } = await requireAccess("settings", "edit");
  const role = await db.role.findUniqueOrThrow({ where: { id: str(f, "roleId") } });
  if (role.key === "owner") back(role.key, "The Owner role always has full access, so nobody can get locked out.");
  const perms: PermissionMap = {};
  for (const m of MODULES) {
    const acts = ACTIONS.filter((a) => f.get(`${m}:${a}`) === "on");
    // Any other action implies being able to see the area.
    if (acts.length && !acts.includes("view")) acts.unshift("view");
    if (acts.length) perms[m] = acts as Action[];
  }
  // Don't let someone lock themselves out of this screen.
  if (user.roleId === role.id && !(perms.settings?.includes("edit"))) back(role.key, "You can't remove Settings access from your own role.");
  const name = str(f, "name") || role.name;
  await db.role.update({ where: { id: role.id }, data: { permissions: perms, name, description: str(f, "description") || null, ownRecordsOnly: f.get("ownRecordsOnly") === "on" } });
  await audit(user.id, "role", role.id, "permissions", { before: role.permissions, after: perms });
  revalidatePath("/", "layout");
  back(role.key, `${name} saved. People with this role see the change the next time they open a page.`, true);
}

export async function addRole(f: FormData) {
  const { user } = await requireAccess("settings", "create");
  const name = str(f, "name");
  if (!name) redirect(`/settings/roles?error=${encodeURIComponent("Give the role a name.")}`);
  const copy = await db.role.findUnique({ where: { id: str(f, "copyFrom") } });
  let key = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "role";
  if (await db.role.findUnique({ where: { key } })) key = `${key}_${Date.now().toString(36)}`;
  const role = await db.role.create({ data: { key, name, description: copy ? `Started from ${copy.name}` : null, permissions: (copy?.permissions ?? {}) as PermissionMap, ownRecordsOnly: copy?.ownRecordsOnly ?? false } });
  await audit(user.id, "role", role.id, "create", { copyFrom: copy?.key ?? null });
  revalidatePath("/settings/roles");
  back(role.key, `${name} added. Pick what it can do below, then save.`, true);
}

export async function deleteRole(f: FormData) {
  const { user } = await requireAccess("settings", "delete");
  const role = await db.role.findUniqueOrThrow({ where: { id: str(f, "roleId") }, include: { _count: { select: { users: true } } } });
  if (role.key === "owner") back(role.key, "The Owner role can't be deleted.");
  if (role._count.users) back(role.key, `Move the ${role._count.users} ${role._count.users === 1 ? "person" : "people"} with this role to another role first (Settings > Users).`);
  await db.role.delete({ where: { id: role.id } });
  await audit(user.id, "role", role.id, "delete", { key: role.key });
  revalidatePath("/settings/roles");
  redirect(`/settings/roles?ok=${encodeURIComponent(`${role.name} deleted.`)}`);
}
