"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "./auth";
import { audit } from "./audit";
import { setSetting } from "./settings";
import { homeBoard } from "./home-board";
import { canSetGoal, isBoardPeriod } from "./home-board-core";

/** The scoreboard for another period (Day / Month / Year). The person's role decides which one, never the screen. */
export async function loadHomeBoard(period: string) {
  const session = await getSession();
  return session && isBoardPeriod(period) ? homeBoard(session, period) : null;
}

/** The company's monthly sales goal; 0 takes the goal bar off. */
export async function saveMonthlyGoal(amount: number): Promise<boolean> {
  const session = await getSession();
  if (!session || !canSetGoal(session.user.role) || !Number.isFinite(amount) || amount < 0 || amount > 1e9) return false;
  await setSetting("sales.monthlyGoal", Math.round(amount), session.user.id);
  await audit(session.user.id, "setting", "sales.monthlyGoal", "update", { value: Math.round(amount) });
  revalidatePath("/");
  return true;
}
