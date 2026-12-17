"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAccess } from "@/lib/auth";
import { tempPassword } from "@/lib/temp-password";
import { sendWelcomeEmail, type WelcomeResult } from "@/lib/welcome-email";
import { setSetting } from "@/lib/settings";
import { removeUser } from "@/lib/remove-user";
import { startPaperwork } from "@/lib/onboarding";
import { removeFaceIdKeys } from "@/lib/face-id";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** The Users page, keeping whichever role tab the person was on (from the page they submitted from). */
async function usersPage(extra?: string) {
  let role = "";
  try { role = new URL((await headers()).get("referer") ?? "").searchParams.get("role") ?? ""; } catch { /* no referer */ }
  const q = [role && /^[a-z_]+$/.test(role) ? `role=${role}` : "", extra ?? ""].filter(Boolean).join("&");
  return `/settings/users${q ? `?${q}` : ""}`;
}
const back = async (msg: string, ok = false): Promise<never> => redirect(await usersPage(`${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`));
const validEmail = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

/**
 * The temporary password is shown once, from a short-lived cookie, never in the address bar, along with whether
 * the login email went out (the copy-and-send message stays as a fallback).
 */
async function showOnce(userId: string, password: string, email: WelcomeResult) {
  (await cookies()).set("ryze_newpw", JSON.stringify({ userId, password, email }), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/settings/users", maxAge: 300 });
}

export async function addUser(f: FormData) {
  const { user } = await requireAccess("settings", "create");
  const name = str(f, "name"), email = str(f, "email").toLowerCase();
  if (!name || !validEmail(email)) await back("Enter a name and a valid email.");
  const role = await db.role.findUnique({ where: { id: str(f, "roleId") } });
  if (!role) await back("Pick a role.");
  if (await db.user.findUnique({ where: { email } })) await back(`${email} already has a login.`);
  const password = tempPassword();
  const u = await db.user.create({ data: { name, email, phone: str(f, "phone") || null, roleId: role!.id, passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true } });
  await audit(user.id, "user", u.id, "create", { role: role!.key });
  if (str(f, "paperwork") !== "skip") await startPaperwork(u.id, user.id);
  await showOnce(u.id, password, await sendWelcomeEmail(u.id, password, user.id));
  revalidatePath("/settings/users");
  redirect(await usersPage());
}

export async function updateUser(f: FormData) {
  const { user } = await requireAccess("settings", "edit");
  const id = str(f, "userId");
  const target = await db.user.findUniqueOrThrow({ where: { id } });
  const op = str(f, "op");
  if (op === "details") {
    const name = str(f, "name"), email = str(f, "email").toLowerCase();
    if (!name || !validEmail(email)) await back("Enter a name and a valid email.");
    if (email !== target.email && (await db.user.findUnique({ where: { email } }))) await back(`${email} already has a login.`);
    await db.user.update({ where: { id }, data: { name, email, phone: str(f, "phone") || null } });
  } else if (op === "role") {
    if (id === user.id) await back("You can't change your own role.");
    await db.user.update({ where: { id }, data: { roleId: str(f, "roleId") } });
  } else if (op === "crew") {
    const crewId = str(f, "crewMemberId");
    await db.crewMember.updateMany({ where: { userId: id }, data: { userId: null } });
    if (crewId) await db.crewMember.update({ where: { id: crewId }, data: { userId: id } });
  } else if (op === "deactivate" || op === "activate") {
    if (id === user.id) await back("You can't turn off your own login.");
    await db.user.update({ where: { id }, data: { active: op === "activate" } });
    if (op === "deactivate") await removeFaceIdKeys(id);
  } else if (op === "password" || op === "welcome") {
    // "welcome" = Resend welcome email for someone who hasn't signed in yet. We only keep a hash of the old
    // temporary password, so both make a new one and email it; the old one stops working.
    if (!target.active) await back(`${target.name}'s login is turned off. Turn it back on first.`);
    const password = tempPassword();
    await db.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true } });
    await removeFaceIdKeys(id); // Face ID sign-in on their phone stops working too
    const email = await sendWelcomeEmail(id, password, user.id);
    await audit(user.id, "user", id, op === "welcome" ? "welcome_resent" : "password_reset", { emailed: email.sent });
    await showOnce(id, password, email);
    revalidatePath("/settings/users");
    redirect(await usersPage());
  } else return;
  await audit(user.id, "user", id, op, op === "role" ? { roleId: str(f, "roleId") } : undefined);
  revalidatePath("/", "layout");
  await back(`${op === "details" ? str(f, "name") : target.name} updated.`, true);
}

/**
 * Deletes a user. Their upcoming appointments, assigned customers and open deals are freed up (they show as
 * "No rep yet" / unassigned). Someone with no history is removed completely; someone with history (notes,
 * deals, quotes...) is removed from the team and can't sign in, but their name stays on those past records.
 */
export async function deleteUser(f: FormData) {
  const { user } = await requireAccess("settings", "delete");
  const id = str(f, "userId");
  if (id === user.id) await back("You can't delete yourself.");
  const target = await db.user.findUniqueOrThrow({ where: { id }, include: { role: true } });
  if (target.role.key === "owner" && (await db.user.count({ where: { role: { key: "owner" }, deletedAt: null, active: true } })) <= 1) await back("This is the only Owner login.");
  await removeUser(id);
  await audit(user.id, "user", id, "delete", { name: target.name, email: target.email });
  revalidatePath("/", "layout");
  await back(`${target.name} was deleted. Their upcoming appointments now show "No rep yet".`, true);
}

/** The iPhone/iPad app link (App Store or TestFlight invite) that goes in login emails. */
export async function saveAppLink(f: FormData) {
  const { user } = await requireAccess("settings", "edit");
  const link = str(f, "appLink");
  if (link && !/^https:\/\/\S+$/.test(link)) await back("The app link should start with https://");
  await setSetting("users.appLink", link, user.id);
  await audit(user.id, "setting", "users.appLink", "update", { link });
  revalidatePath("/settings/users");
  await back(link ? "App link saved. It goes in every login email." : "App link removed. Login emails will say to add RyzeOS to the Home Screen.", true);
}

/** Oldest iPhone/iPad app version allowed: anyone older gets the update popup with no "Later" button. Blank = only suggest updates. */
export async function saveMinAppVersion(f: FormData) {
  const { user } = await requireAccess("settings", "edit");
  const v = str(f, "minVersion");
  if (v && !/^\d+(\.\d+){0,2}$/.test(v)) await back("Type a version number like 1.7");
  await setSetting("app.minVersion", v, user.id);
  await audit(user.id, "setting", "app.minVersion", "update", { version: v });
  revalidatePath("/settings/users");
  await back(v ? `Saved. Anyone on an app older than ${v} must update before using RyzeOS.` : "Saved. The app will only suggest updates (with a Later button).", true);
}

/** MOD managers (David 2026-12-16): the people a rep can pick as "who took the MOD call". None ticked = Owner, Admin and Sales Manager roles. */
export async function saveModManagers(f: FormData) {
  const { user } = await requireAccess("settings", "edit");
  if (!["owner", "general_manager"].includes(user.role.key)) await back("Only an Owner or Admin can pick MOD managers.");
  const picked = [...new Set(f.getAll("modIds").map(String))];
  const ids = picked.length ? (await db.user.findMany({ where: { id: { in: picked }, deletedAt: null, active: true }, select: { id: true } })).map((u) => u.id) : [];
  await setSetting("mod.managers", ids.length ? JSON.stringify(ids) : "", user.id);
  await audit(user.id, "setting", "mod.managers", "update", { ids });
  revalidatePath("/", "layout");
  await back(ids.length ? `Saved. ${ids.length} MOD manager${ids.length === 1 ? "" : "s"} can be picked on MOD calls.` : "Saved. Nobody ticked, so every Owner, Admin and Sales Manager can be picked.", true);
}
