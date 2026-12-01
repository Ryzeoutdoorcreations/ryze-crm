"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireAccess } from "@/lib/auth";
import { randomBytes } from "node:crypto";
import { tempPassword } from "@/lib/temp-password";
import { sendWelcomeEmail, type WelcomeResult } from "@/lib/welcome-email";
import { setSetting } from "@/lib/settings";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (msg: string, ok = false) => redirect(`/settings/users?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);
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
  if (!name || !validEmail(email)) back("Enter a name and a valid email.");
  const role = await db.role.findUnique({ where: { id: str(f, "roleId") } });
  if (!role) back("Pick a role.");
  if (await db.user.findUnique({ where: { email } })) back(`${email} already has a login.`);
  const password = tempPassword();
  const u = await db.user.create({ data: { name, email, phone: str(f, "phone") || null, roleId: role!.id, passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true } });
  await audit(user.id, "user", u.id, "create", { role: role!.key });
  await showOnce(u.id, password, await sendWelcomeEmail(u.id, password, user.id));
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
  } else if (op === "password" || op === "welcome") {
    // "welcome" = Resend welcome email for someone who hasn't signed in yet. We only keep a hash of the old
    // temporary password, so both make a new one and email it; the old one stops working.
    if (!target.active) back(`${target.name}'s login is turned off. Turn it back on first.`);
    const password = tempPassword();
    await db.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true } });
    const email = await sendWelcomeEmail(id, password, user.id);
    await audit(user.id, "user", id, op === "welcome" ? "welcome_resent" : "password_reset", { emailed: email.sent });
    await showOnce(id, password, email);
    revalidatePath("/settings/users");
    redirect("/settings/users");
  } else return;
  await audit(user.id, "user", id, op, op === "role" ? { roleId: str(f, "roleId") } : undefined);
  revalidatePath("/", "layout");
  back(`${op === "details" ? str(f, "name") : target.name} updated.`, true);
}

/**
 * Deletes a user. Their upcoming appointments, assigned customers and open deals are freed up (they show as
 * "No rep yet" / unassigned). Someone with no history is removed completely; someone with history (notes,
 * deals, quotes...) is removed from the team and can't sign in, but their name stays on those past records.
 */
export async function deleteUser(f: FormData) {
  const { user } = await requireAccess("settings", "delete");
  const id = str(f, "userId");
  if (id === user.id) back("You can't delete yourself.");
  const target = await db.user.findUniqueOrThrow({ where: { id }, include: { role: true } });
  if (target.role.key === "owner" && (await db.user.count({ where: { role: { key: "owner" }, deletedAt: null, active: true } })) <= 1) back("This is the only Owner login.");
  await db.$transaction([
    db.appointment.updateMany({ where: { assignedToId: id, status: { in: ["scheduled", "confirmed"] } }, data: { assignedToId: null } }),
    db.user.update({ where: { id }, data: { shadowAppointments: { set: [] } } }),
    db.customer.updateMany({ where: { assignedToId: id }, data: { assignedToId: null } }),
    db.opportunity.updateMany({ where: { ownerId: id, stage: { isWon: false, isLost: false } }, data: { ownerId: null } }),
    db.job.updateMany({ where: { projectManagerId: id, completedAt: null }, data: { projectManagerId: null } }),
    db.crewMember.updateMany({ where: { userId: id }, data: { userId: null } }),
  ]);
  const c = (await db.user.findUniqueOrThrow({ where: { id }, select: { _count: { select: {
    activities: true, auditLogs: true, ownedOpportunities: true, setOpportunities: true, appointments: true, managedJobs: true } } } }))._count;
  if (!Object.values(c).some((n) => n > 0)) {
    await db.user.delete({ where: { id } });
  } else {
    // Has history (notes, deals, appointments...): keep the name on those records, remove everything else.
    await db.user.update({ where: { id }, data: { active: false, deletedAt: new Date(), email: `deleted-${id}@removed.invalid`, phone: null,
      passwordHash: await bcrypt.hash(randomBytes(24).toString("hex"), 10), mustChangePassword: false } });
  }
  await audit(user.id, "user", id, "delete", { name: target.name, email: target.email });
  revalidatePath("/", "layout");
  back(`${target.name} was deleted. Their upcoming appointments now show "No rep yet".`, true);
}

/** The iPhone/iPad app link (App Store or TestFlight invite) that goes in login emails. */
export async function saveAppLink(f: FormData) {
  const { user } = await requireAccess("settings", "edit");
  const link = str(f, "appLink");
  if (link && !/^https:\/\/\S+$/.test(link)) back("The app link should start with https://");
  await setSetting("users.appLink", link, user.id);
  await audit(user.id, "setting", "users.appLink", "update", { link });
  revalidatePath("/settings/users");
  back(link ? "App link saved. It goes in every login email." : "App link removed. Login emails will say to add RyzeOS to the Home Screen.", true);
}
