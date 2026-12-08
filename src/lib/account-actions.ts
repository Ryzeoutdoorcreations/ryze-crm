"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "./db";
import { audit } from "./audit";
import { destroySession, getSession } from "./auth";
import { removeUser } from "./remove-user";
import { APP_REVIEW_EMAIL } from "./app-review";
import { removeFaceIdKeys } from "./face-id";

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
  await removeFaceIdKeys(session.user.id); // Face ID sign-in turns back on with the new password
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

/**
 * "Delete my account" (Apple guideline 5.1.1(v)): anyone can delete their own login from My account.
 * Their name stays on past company records (quotes, notes, jobs) but they can't sign in again, and their
 * email, phone, password and notification devices are removed. The last Owner can't delete themselves.
 * Apple's demo login is wiped the same way, then made again right away (empty) so the review can carry on.
 */
export async function deleteOwnAccount(f: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const fail = (m: string) => redirect(`/account?error=${encodeURIComponent(m)}#delete`);
  if (str(f, "confirm").toUpperCase() !== "DELETE") fail('Type DELETE in the box to confirm.');
  if (!(await bcrypt.compare(String(f.get("current") ?? ""), session.user.passwordHash))) fail("Your password isn't right.");
  const { user } = session;
  if (user.role.key === "owner" && (await db.user.count({ where: { role: { key: "owner" }, deletedAt: null, active: true } })) <= 1)
    fail("You're the only Owner. Make someone else an Owner in Settings > Users first.");
  await audit(user.id, "user", user.id, "delete_own_account", { name: user.name, email: user.email, appReview: user.email === APP_REVIEW_EMAIL });
  await removeUser(user.id);
  const reviewPassword = process.env.APP_REVIEW_PASSWORD?.trim();
  if (user.email === APP_REVIEW_EMAIL && reviewPassword && reviewPassword.length >= 10)
    await db.user.create({ data: { name: "Apple App Review", email: APP_REVIEW_EMAIL, passwordHash: await bcrypt.hash(reviewPassword, 10), roleId: user.roleId } }).catch(() => {});
  await destroySession();
  redirect("/login?deleted=1");
}

/** Unblock someone from My account. */
export async function unblockPerson(f: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  await db.chatBlock.delete({ where: { userId_blockedId: { userId: session.user.id, blockedId: str(f, "userId") } } }).catch(() => {});
  revalidatePath("/account");
  redirect("/account?ok=Unblocked.#blocked");
}
