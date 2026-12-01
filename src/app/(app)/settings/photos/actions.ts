"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { setSetting } from "@/lib/settings";
import { ensureRequirements, isTag } from "@/lib/photos";
import { requireChecklistAdmin } from "../checklist/actions";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const done = (msg: string) => { revalidatePath("/settings/photos"); redirect(`/settings/photos?ok=${encodeURIComponent(msg)}`); };
const fail = (msg: string) => redirect(`/settings/photos?error=${encodeURIComponent(msg)}`);

function fields(f: FormData) {
  const name = str(f, "name").slice(0, 120), phase = str(f, "phase");
  if (!name) fail("Give the photo a name.");
  if (!isTag(phase) || phase === "issue") fail("Pick when it's taken.");
  return { name, phase, help: str(f, "help").slice(0, 300) || null, requiredToBook: phase === "site_survey" && f.get("requiredToBook") === "on" };
}

export async function saveRequirementAction(f: FormData) {
  const s = await requireChecklistAdmin();
  const id = str(f, "id"), data = fields(f);
  await db.photoRequirement.update({ where: { id }, data });
  await audit(s.user.id, "photo_requirement", id, "update", data);
  done(`Saved “${data.name}”.`);
}

export async function addRequirementAction(f: FormData) {
  const s = await requireChecklistAdmin();
  await ensureRequirements();
  const data = fields(f);
  const last = await db.photoRequirement.aggregate({ _max: { order: true } });
  const r = await db.photoRequirement.create({ data: { ...data, order: (last._max.order ?? -1) + 1 } });
  await audit(s.user.id, "photo_requirement", r.id, "create", data);
  done(`Added “${data.name}”.`);
}

/** Removing keeps the photos already taken for it (they just stop counting toward the list). */
export async function removeRequirementAction(f: FormData) {
  const s = await requireChecklistAdmin();
  const id = str(f, "id");
  const r = await db.photoRequirement.update({ where: { id }, data: { active: false } });
  await audit(s.user.id, "photo_requirement", id, "remove");
  done(`Removed “${r.name}”.`);
}

export async function moveRequirementAction(f: FormData) {
  await requireChecklistAdmin();
  const id = str(f, "id"), dir = str(f, "dir") === "up" ? -1 : 1;
  const all = await db.photoRequirement.findMany({ where: { active: true }, orderBy: { order: "asc" } });
  const i = all.findIndex((r) => r.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= all.length) return done("Moved.");
  [all[i], all[j]] = [all[j], all[i]];
  await db.$transaction(all.map((r, k) => db.photoRequirement.update({ where: { id: r.id }, data: { order: k } })));
  done("Moved.");
}

export async function saveInstallMinimumAction(f: FormData) {
  const s = await requireChecklistAdmin();
  const n = Math.round(Number(str(f, "min")));
  if (!Number.isFinite(n) || n < 0 || n > 50) fail("Pick a number from 0 to 50.");
  await setSetting("photos.minBeforeInstall", n, s.user.id);
  done(n ? `Reps need ${n} photo${n === 1 ? "" : "s"} before booking an install.` : "Photos are no longer needed to book an install.");
}
