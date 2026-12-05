import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { cache } from "react";
import { db } from "./db";
import { can, mergePermissions, ownRecordsLimits, type Action, type Module, type PermissionMap } from "./permissions";

const COOKIE = "ryze_session";
const secret = () => new TextEncoder().encode(process.env.AUTH_SECRET ?? "");
const MAX_AGE = 60 * 60 * 12; // 12 hours

export async function createSession(userId: string) {
  const token = await new SignJWT({ sub: userId }).setProtectedHeader({ alg: "HS256" }).setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`).sign(secret());
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: MAX_AGE });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export const getSession = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const user = await db.user.findUnique({ where: { id: String(payload.sub) }, include: { role: true, crewMember: { select: { id: true } } } });
    if (!user || !user.active) return null;
    const perms = ownRecordsLimits(mergePermissions(user.role.permissions as PermissionMap, user.permissionOverrides as PermissionMap | null), user.role.ownRecordsOnly);
    return { user, perms };
  } catch {
    return null;
  }
});

const HOME_SCREENS: [Module, string][] = [["dashboard", "/dashboard"], ["leads", "/new-leads"], ["pipeline", "/pipeline"], ["production", "/production"], ["customers", "/customers"], ["quotes", "/quotes"], ["scheduling", "/schedule"], ["projects", "/crew"], ["events", "/events"], ["pergola", "/pergolas"]];

/** Use at the top of every page and server action. */
export async function requireAccess(module: Module, action: Action = "view") {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!can(session.perms, module, action)) {
    // Send people to the first screen their role can open (the dashboard is owners and managers only),
    // never back to a page that would turn them away again.
    const home = HOME_SCREENS.find(([m]) => can(session.perms, m))?.[1] ?? "/login";
    redirect(module === "dashboard" ? home : `${home}?denied=${module}`);
  }
  return session;
}
