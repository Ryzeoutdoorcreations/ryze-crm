import "server-only";
import { redirect } from "next/navigation";
import { getSession } from "../auth";
import { getSetting } from "../settings";

/**
 * Who opens the AI Command Center. David 2026-12-18 plan: Owner only at first (Admins later, his call).
 * Kept in one place so widening it is a one-line change.
 */
export const COMMAND_CENTER_ROLES = ["owner"];
export const canSeeCommandCenter = (roleKey: string | null | undefined) => COMMAND_CENTER_ROLES.includes(roleKey ?? "");

export async function requireCommandCenter() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canSeeCommandCenter(session.user.role.key)) redirect("/?denied=command_center");
  return session;
}

/** True while the Owner's emergency switch is on. Every AI agent run (phase 2 onward) must check this first. */
export const agentsStopped = async () => Number(await getSetting("agents.stopAll")) === 1;
