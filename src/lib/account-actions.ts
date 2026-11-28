"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "./db";
import { audit } from "./audit";
import { getSession } from "./auth";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Choose a new password. `from` is where to come back to with a message. */
export async function changeOwnPassword(f: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const from = str(f, "from") === "account" ? "/account" : "/account/password";
  const current = String(f.get("current") ?? ""), next = String(f.get("password") ?? ""), again = String(f.get("again") ?? "");
  const fail = (m: string) => redirect(`${from}?error=${encodeURIComponent(m)}`);
  if (!(await bcrypt.compare(current, session.user.passwordHash))) fail("Your current password isn't right.");
  if (next.length < 10) fail("Use at least 10 characters.");
  if (next !== again) fail("The two new passwords don't match.");
  if (next === current) fail("Pick a password different from the temporary one.");
  await db.user.update({ where: { id: session.user.id }, data: { passwordHash: await bcrypt.hash(next, 10), mustChangePassword: false } });
  await audit(session.user.id, "user", session.user.id, "password_changed");
  redirect(from === "/account" ? "/account?ok=Password%20changed." : "/");
}

export async function updateOwnName(f: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const name = str(f, "name");
  if (!name) redirect("/account?error=Enter%20your%20name.");
  await db.user.update({ where: { id: session.user.id }, data: { name, phone: str(f, "phone") || null } });
  revalidatePath("/", "layout");
  redirect("/account?ok=Saved.");
}
