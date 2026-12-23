"use server";
import { revalidatePath } from "next/cache";
import { db } from "./db";
import { getSession } from "./auth";
import { NAV } from "./nav";

/** Save this person's own order for the home page tiles. An empty list goes back to the standard order. */
export async function saveHomeTileOrder(order: string[]): Promise<boolean> {
  const session = await getSession();
  if (!session || !Array.isArray(order)) return false;
  const known = new Set(NAV.map((n) => n.href));
  const homeTileOrder = [...new Set(order)].filter((h) => known.has(h));
  await db.user.update({ where: { id: session.user.id }, data: { homeTileOrder } });
  revalidatePath("/");
  return true;
}
