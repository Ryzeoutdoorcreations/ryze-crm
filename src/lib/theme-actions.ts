"use server";
import { cookies } from "next/headers";
import { db } from "./db";
import { getSession } from "./auth";
import { THEME_COOKIE, asTheme } from "./theme";

/** Save this person's appearance (Light / Dark / Match device). */
export async function saveTheme(value: string) {
  const session = await getSession();
  if (!session) return;
  const theme = asTheme(value);
  await db.user.update({ where: { id: session.user.id }, data: { theme } });
  (await cookies()).set(THEME_COOKIE, theme, { path: "/", maxAge: 60 * 60 * 24 * 400, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
}
