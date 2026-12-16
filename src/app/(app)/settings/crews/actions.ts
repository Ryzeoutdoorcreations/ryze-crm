"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { tempPassword } from "@/lib/temp-password";
import { startPaperwork } from "@/lib/onboarding";
import { sendWelcomeEmail } from "@/lib/welcome-email";
import { requireCrewAdmin } from "./access";
import { CREW_KINDS } from "@/lib/crews";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const fail = (msg: string) => redirect(`/settings/crews?error=${encodeURIComponent(msg)}`);
const done = (msg: string) => { revalidatePath("/settings/crews"); revalidatePath("/production/calendar"); revalidatePath("/settings/users"); redirect(`/settings/crews?ok=${encodeURIComponent(msg)}`); };
const validEmail = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

/**
 * Gives a crew member a Field Crew login (only their own work orders, no prices). The temporary password
 * is shown once on the Crews page from a short-lived cookie, never in the address bar.
 */
async function giveLogin(crewId: string, name: string, email: string, phone: string | null, byUserId: string) {
  if (!validEmail(email)) fail("Enter a valid email for their login.");
  if (await db.user.findUnique({ where: { email } })) fail(`${email} already has a login.`);
  const role = await db.role.findUnique({ where: { key: "installer" } });
  if (!role) fail("The Field Crew role is missing. Check Settings → Roles.");
  const password = tempPassword();
  const u = await db.user.create({ data: { name, email, phone, roleId: role!.id, passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true } });
  await db.crewMember.update({ where: { id: crewId }, data: { userId: u.id } });
  await audit(byUserId, "user", u.id, "create", { role: "installer", crewMemberId: crewId });
  // Subcontractors sign the Subcontractor Agreement, W-9 and direct deposit form first (Settings › Onboarding paperwork).
  // In-house crew aren't subs, so they skip it.
  const crew = await db.crewMember.findUnique({ where: { id: crewId }, select: { kind: true } });
  if (crew?.kind === "subcontractor") await startPaperwork(u.id, byUserId);
  const sent = await sendWelcomeEmail(u.id, password, byUserId);
  (await cookies()).set("ryze_crewpw", JSON.stringify({ userId: u.id, password, email: sent }), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/settings/crews", maxAge: 300 });
}

export async function updateCrewAction(f: FormData) {
  const session = await requireCrewAdmin();
  const id = str(f, "id"), kind = str(f, "kind"), email = str(f, "email").toLowerCase();
  const data = { kind: CREW_KINDS[kind] ? kind : "subcontractor", active: str(f, "active") === "1", phone: str(f, "phone") || null, name: str(f, "name"), rateSheetId: str(f, "rateSheetId") || null };
  if (!data.name) fail("Name can't be empty.");
  try { await db.crewMember.update({ where: { id }, data }); }
  catch { fail("Another crew member already has that name."); }
  await audit(session.user.id, "crew", id, "update", data);
  const linked = await db.crewMember.findUnique({ where: { id }, select: { userId: true } });
  if (email && !linked?.userId) await giveLogin(id, data.name, email, data.phone, session.user.id);
  done(`${data.name} saved.`);
}

export async function addCrewAction(f: FormData) {
  const session = await requireCrewAdmin();
  const name = str(f, "name"), kind = str(f, "kind"), phone = str(f, "phone") || null, email = str(f, "email").toLowerCase();
  if (!name) fail("Enter a name.");
  if (email && !validEmail(email)) fail("Enter a valid email for their login.");
  const existing = await db.crewMember.findUnique({ where: { name } });
  let id: string;
  if (existing && !existing.active) {
    // Someone cleared out earlier (or from Jobber) comes back with their past visits.
    id = (await db.crewMember.update({ where: { id: existing.id }, data: { active: true, kind: CREW_KINDS[kind] ? kind : "subcontractor", phone: phone ?? existing.phone } })).id;
  } else if (existing) {
    return fail("There's already someone with that name.");
  } else {
    id = (await db.crewMember.create({ data: { name, kind: CREW_KINDS[kind] ? kind : "subcontractor", phone } })).id;
  }
  await audit(session.user.id, "crew", id, "create", { name, kind });
  if (email && !existing?.userId) await giveLogin(id, name, email, phone, session.user.id);
  done(email ? `${name} added with a login.` : `${name} added.`);
}
