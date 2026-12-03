"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { tourFor, TOUR_KEYS } from "@/lib/tutorials";
import { mergePermissions, type PermissionMap } from "@/lib/permissions";
import { assignRun, canManageTraining, endRun, saveStep, startRun } from "@/lib/tutorial-runs";

async function me() {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}

/** Start (or replay) this person's walkthrough. Returns where its practice customer lives, for the Sales walkthrough. */
export async function startTrainingAction(tour?: string) {
  const s = await me();
  const key = tour && (TOUR_KEYS as string[]).includes(tour) ? tour : tourFor(s.user.role.key, s.perms);
  const run = await startRun(s.user.id, key);
  revalidatePath("/", "layout");
  return { id: run.id, tour: run.tour, customerId: run.practiceCustomerIds[0] ?? null };
}

export async function saveTrainingStepAction(runId: string, step: number) {
  const s = await me();
  await saveStep(s.user.id, runId, step);
}

export async function endTrainingAction(runId: string, status: "done" | "skipped") {
  const s = await me();
  await endRun(s.user.id, runId, status === "done" ? "done" : "skipped");
  revalidatePath("/", "layout");
}

/** The Training screen's button: start it, then open Home where the walkthrough picks up. */
export async function startTrainingForm() {
  await startTrainingAction();
  redirect("/");
}

/** Settings › Training: Owner/Admin assigns it again to one person, or to everyone who hasn't finished. */
export async function assignTrainingAction(formData: FormData) {
  const s = await me();
  if (!canManageTraining(s.user.role.key)) redirect("/settings");
  const ids = formData.getAll("userId").map(String).filter(Boolean);
  const users = await db.user.findMany({ where: { id: { in: ids }, active: true, deletedAt: null }, select: { id: true, name: true, role: true, permissionOverrides: true } });
  for (const u of users) {
    const perms = mergePermissions(u.role.permissions as PermissionMap, u.permissionOverrides as PermissionMap | null);
    await assignRun(u.id, tourFor(u.role.key, perms), s.user.id);
  }
  revalidatePath("/settings/training");
  redirect(`/settings/training?ok=${encodeURIComponent(users.length === 1 ? `Training assigned to ${users[0].name}. It opens on their next screen.` : `Training assigned to ${users.length} people.`)}`);
}
