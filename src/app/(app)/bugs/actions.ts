"use server";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { canManageBugs, closeReport, markFixed, startFix } from "@/lib/bug-reports";
import { setSetting } from "@/lib/settings";
import { audit } from "@/lib/audit";

async function manager() {
  const s = await getSession();
  if (!s || !canManageBugs(s.user.role.key)) throw new Error("Only the Owner and Admins can do that.");
  return s;
}
const refresh = (id?: string) => { revalidatePath("/bugs"); if (id) revalidatePath(`/bugs/${id}`); };

export async function fixBug(id: string) {
  const s = await manager();
  try { await startFix(id); } catch (e) { return { error: `GitHub didn't take it: ${String((e as Error).message).slice(0, 160)}` }; }
  await audit(s.user.id, "bug_report", id, "bug_autofix_start", {});
  refresh(id);
  return { ok: true };
}

export async function closeBug(id: string) {
  const s = await manager();
  await closeReport(id, s.user.name.split(/\s+/)[0]);
  await audit(s.user.id, "bug_report", id, "bug_close", {});
  refresh(id);
  return { ok: true };
}

export async function fixedBug(id: string) {
  const s = await manager();
  await markFixed(id, s.user.name.split(/\s+/)[0]);
  await audit(s.user.id, "bug_report", id, "bug_mark_fixed", {});
  refresh(id);
  return { ok: true };
}

export async function setAutoFix(on: boolean) {
  const s = await manager();
  await setSetting("bugs.autoFix", on ? 1 : 0, s.user.id);
  refresh();
  return { ok: true };
}
