"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AUTO_RULES, STEP_KINDS, ensureChecklistSteps } from "@/lib/projects";
import { DEFAULT_TEMPLATES, UPDATE_MODES, saveUpdateSettings, type UpdateMode } from "@/lib/customer-updates";

export async function requireChecklistAdmin() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!can(s.perms, "settings") && !can(s.perms, "projects", "edit")) redirect("/");
  return s;
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const done = (msg: string) => { revalidatePath("/settings/checklist"); revalidatePath("/projects"); redirect(`/settings/checklist?ok=${encodeURIComponent(msg)}`); };

function fields(f: FormData) {
  const name = str(f, "name").slice(0, 120);
  if (!name) redirect(`/settings/checklist?error=${encodeURIComponent("Give the step a name.")}`);
  const kind = str(f, "kind"), auto = str(f, "auto");
  return { name, who: str(f, "who") === "crew" ? "crew" : "pm", kind: kind in STEP_KINDS ? kind : "check", auto: auto in AUTO_RULES ? auto : null,
    movesToStageKey: str(f, "movesTo") || null, help: str(f, "help").slice(0, 300) || null };
}

export async function saveStepAction(f: FormData) {
  const s = await requireChecklistAdmin();
  const id = str(f, "id"), data = fields(f);
  await db.checklistStep.update({ where: { id }, data });
  await audit(s.user.id, "checklist_step", id, "update", data);
  done(`Saved “${data.name}”.`);
}

export async function addStepAction(f: FormData) {
  const s = await requireChecklistAdmin();
  await ensureChecklistSteps();
  const data = fields(f);
  const last = await db.checklistStep.aggregate({ where: { active: true }, _max: { order: true } });
  const st = await db.checklistStep.create({ data: { ...data, order: (last._max.order ?? -1) + 1 } });
  await audit(s.user.id, "checklist_step", st.id, "create", data);
  done(`Added “${data.name}”.`);
}

export async function moveStepAction(f: FormData) {
  const s = await requireChecklistAdmin();
  const id = str(f, "id"), dir = str(f, "dir") === "up" ? -1 : 1;
  const steps = await db.checklistStep.findMany({ where: { active: true }, orderBy: { order: "asc" } });
  const i = steps.findIndex((x) => x.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= steps.length) done("Nothing to move.");
  [steps[i], steps[j]] = [steps[j], steps[i]];
  await db.$transaction(steps.map((x, k) => db.checklistStep.update({ where: { id: x.id }, data: { order: k } })));
  await audit(s.user.id, "checklist_step", id, "reorder", { dir });
  done("Order saved.");
}

/** Hidden, not deleted, so ticks on past jobs keep their history. */
export async function removeStepAction(f: FormData) {
  const s = await requireChecklistAdmin();
  const id = str(f, "id");
  const st = await db.checklistStep.update({ where: { id }, data: { active: false } });
  await audit(s.user.id, "checklist_step", id, "remove", {});
  done(`Removed “${st.name}”.`);
}

/** Customer update texts / emails: on (automatic), PM presses Send, or off; and the wording. */
export async function saveCustomerUpdatesAction(f: FormData) {
  const s = await requireChecklistAdmin();
  const mode = str(f, "mode") as UpdateMode;
  const templates = { scheduled: str(f, "scheduled") || DEFAULT_TEMPLATES.scheduled, complete: str(f, "complete") || DEFAULT_TEMPLATES.complete,
    service: str(f, "service") || DEFAULT_TEMPLATES.service };
  await saveUpdateSettings(mode in UPDATE_MODES ? mode : "auto", templates);
  await audit(s.user.id, "setting", "projects.customerUpdates", "update", { mode });
  done("Customer updates saved.");
}
