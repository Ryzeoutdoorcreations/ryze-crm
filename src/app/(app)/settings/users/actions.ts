"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAccess } from "@/lib/auth";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (msg: string, ok = false) => redirect(`/settings/users?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);

export async function addUser(f: FormData) {
  const { user } = await requireAccess("settings", "create");
  const name = str(f, "name"), email = str(f, "email").toLowerCase(), password = str(f, "password");
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) back("Enter a name and a valid email.");
  if (password.length < 8) back("The temporary password needs at least 8 characters.");
  const role = await db.role.findUnique({ where: { id: str(f, "roleId") } });
  if (!role) back("Pick a role.");
  if (await db.user.findUnique({ where: { email } })) back(`${email} already has a login.`);
  const u = await db.user.create({ data: { name, email, phone: str(f, "phone") || null, roleId: role!.id, passwordHash: await bcrypt.hash(password, 10) } });
  await audit(user.id, "user", u.id, "create", { role: role!.key });
  revalidatePath("/settings/users");
  back(`${name} can now sign in with ${email} and the temporary password you set.`, true);
}

export async function updateUser(f: FormData) {
  const { user } = await requireAccess("settings", "edit");
  const id = str(f, "userId");
  const target = await db.user.findUniqueOrThrow({ where: { id } });
  const op = str(f, "op");
  if (op === "role") {
    if (id === user.id) back("You can't change your own role.");
    await db.user.update({ where: { id }, data: { roleId: str(f, "roleId") } });
  } else if (op === "deactivate" || op === "activate") {
    if (id === user.id) back("You can't turn off your own login.");
    await db.user.update({ where: { id }, data: { active: op === "activate" } });
  } else if (op === "password") {
    const pw = str(f, "password");
    if (pw.length < 8) back("The new password needs at least 8 characters.");
    await db.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(pw, 10) } });
  } else return;
  await audit(user.id, "user", id, op, op === "role" ? { roleId: str(f, "roleId") } : undefined);
  revalidatePath("/settings/users");
  back(op === "password" ? `New password set for ${target.name}.` : `${target.name} updated.`, true);
}
