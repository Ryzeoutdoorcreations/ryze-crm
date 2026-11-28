"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAccess } from "@/lib/auth";
import { tempPassword } from "@/lib/temp-password";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (msg: string, ok = false) => redirect(`/settings/users?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);
const validEmail = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

/** The temporary password is shown once, from a short-lived cookie, never in the address bar. */
async function showOnce(userId: string, password: string) {
  (await cookies()).set("ryze_newpw", JSON.stringify({ userId, password }), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/settings/users", maxAge: 300 });
}

export async function addUser(f: FormData) {
  const { user } = await requireAccess("settings", "create");
  const name = str(f, "name"), email = str(f, "email").toLowerCase();
  if (!name || !validEmail(email)) back("Enter a name and a valid email.");
  const role = await db.role.findUnique({ where: { id: str(f, "roleId") } });
  if (!role) back("Pick a role.");
  if (await db.user.findUnique({ where: { email } })) back(`${email} already has a login.`);
  const password = tempPassword();
  const u = await db.user.create({ data: { name, email, phone: str(f, "phone") || null, roleId: role!.id, passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true } });
  await audit(user.id, "user", u.id, "create", { role: role!.key });
  await showOnce(u.id, password);
  revalidatePath("/settings/users");
  redirect("/settings/users");
}

export async function updateUser(f: FormData) {
  const { user } = await requireAccess("settings", "edit");
  const id = str(f, "userId");
  const target = await db.user.findUniqueOrThrow({ where: { id } });
  const op = str(f, "op");
  if (op === "details") {
    const name = str(f, "name"), email = str(f, "email").toLowerCase();
    if (!name || !validEmail(email)) back("Enter a name and a valid email.");
    if (email !== target.email && (await db.user.findUnique({ where: { email } }))) back(`${email} already has a login.`);
    await db.user.update({ where: { id }, data: { name, email, phone: str(f, "phone") || null } });
  } else if (op === "role") {
    if (id === user.id) back("You can't change your own role.");
    await db.user.update({ where: { id }, data: { roleId: str(f, "roleId") } });
  } else if (op === "crew") {
    const crewId = str(f, "crewMemberId");
    await db.crewMember.updateMany({ where: { userId: id }, data: { userId: null } });
    if (crewId) await db.crewMember.update({ where: { id: crewId }, data: { userId: id } });
  } else if (op === "deactivate" || op === "activate") {
    if (id === user.id) back("You can't turn off your own login.");
    await db.user.update({ where: { id }, data: { active: op === "activate" } });
  } else if (op === "password") {
    const password = tempPassword();
    await db.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true } });
    await audit(user.id, "user", id, "password_reset");
    await showOnce(id, password);
    revalidatePath("/settings/users");
    redirect("/settings/users");
  } else return;
  await audit(user.id, "user", id, op, op === "role" ? { roleId: str(f, "roleId") } : undefined);
  revalidatePath("/", "layout");
  back(`${op === "details" ? str(f, "name") : target.name} updated.`, true);
}
