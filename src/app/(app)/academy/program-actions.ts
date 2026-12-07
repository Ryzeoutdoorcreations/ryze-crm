"use server";
/**
 * Ryze 10-Step Sales Process (David 2026-12-06): Roleplay Center practice, manager coaching, roleplay sign-off,
 * coaching reassignment by weakness, program settings (certification requirements, final exam) and Quick Reference.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManageAcademy, resetCourse, teamRolesFor } from "@/lib/academy-server";
import { asSim, maybeCertifyProgram, optionalCourseKeys, REQ_KEYS } from "@/lib/academy-program";
import { audit } from "@/lib/audit";

async function me() {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}
const str = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const refresh = () => revalidatePath("/academy", "layout");
const back = (f: FormData, fallback: string) => { const r = str(f, "ret", 300); return r.startsWith("/academy") ? r : fallback; };
const withMsg = (url: string, k: "ok" | "err", msg: string) => `${url}${url.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(msg)}`;

/** A manager who follows this person on the team dashboard (Owner/Admin: anyone). */
async function coachOf(userId: string) {
  const s = await me();
  const roles = teamRolesFor(s.user.role.key);
  const u = await db.user.findUnique({ where: { id: userId }, select: { id: true, role: { select: { key: true } } } });
  const self = u?.id === s.user.id && !canManageAcademy(s.user.role.key);
  if (!u || self || (roles !== null && !roles.includes(u.role.key))) redirect("/academy");
  return s;
}

/** Rep: "I practiced this scenario" (with a partner or a manager). */
export async function markPracticedAction(formData: FormData) {
  const s = await me();
  const scenarioId = str(formData, "scenarioId", 40);
  const sc = await db.academyScenario.findFirst({ where: { id: scenarioId, active: true }, select: { id: true } });
  if (sc) await db.academyPractice.create({ data: { userId: s.user.id, scenarioId: sc.id } });
  refresh();
  redirect(back(formData, "/academy/roleplay"));
}

/** Manager: coaching feedback on a rep, optionally for a scenario or a sales step, with a 1-5 rating. */
export async function addCoachingAction(formData: FormData) {
  const userId = str(formData, "userId", 40);
  const s = await coachOf(userId);
  const note = str(formData, "note", 2000);
  const ret = back(formData, `/academy/team/${userId}`);
  if (!note) redirect(withMsg(ret, "err", "Write the feedback first"));
  const scenarioId = str(formData, "scenarioId", 40) || null, courseId = str(formData, "courseId", 40) || null;
  const rating = Number(formData.get("rating"));
  await db.academyCoaching.create({ data: { userId, coachId: s.user.id, note, scenarioId, courseId, rating: rating >= 1 && rating <= 5 ? Math.round(rating) : null } });
  refresh();
  redirect(withMsg(ret, "ok", "Coaching note saved"));
}

/** Manager: approve the rep's practical roleplay competency for a program (kept forever; latest counts). */
export async function signoffAction(formData: FormData) {
  const userId = str(formData, "userId", 40);
  const s = await coachOf(userId);
  const programId = str(formData, "programId", 40);
  const ret = back(formData, `/academy/team/${userId}`);
  if (!(await db.academyProgram.findUnique({ where: { id: programId } }))) redirect(ret);
  const so = await db.academySignoff.create({ data: { userId, programId, managerId: s.user.id, note: str(formData, "note", 1000) } });
  await audit(s.user.id, "academy_signoff", so.id, "approve", { userId, programId });
  const cert = await maybeCertifyProgram(userId, programId);
  refresh();
  redirect(withMsg(ret, "ok", cert ? "Roleplay approved. Certification issued" : "Roleplay competency approved"));
}

/**
 * Sales Coaching: send a rep back through one sales step because of a weakness. Their earlier progress on that step
 * is saved on the reset record (nothing is deleted from history), the step is assigned to them again with a due date,
 * and the reason is kept as a coaching note.
 */
export async function coachReassignAction(formData: FormData) {
  const userId = str(formData, "userId", 40);
  const s = await coachOf(userId);
  const courseId = str(formData, "courseId", 40);
  const ret = back(formData, `/academy/team/${userId}`);
  const c = await db.academyCourse.findFirst({ where: { id: courseId, status: "published" }, select: { id: true, title: true, guide: true } });
  if (!c) redirect(withMsg(ret, "err", "Pick a sales step"));
  const days = Math.min(90, Math.max(1, Number(formData.get("days")) || 7));
  await resetCourse(userId, c.id, s.user.id);
  await audit(s.user.id, "academy_course", c.id, "reassign", { userId, days });
  await db.academyAssignment.create({ data: { courseId: c.id, userId, dueAt: new Date(Date.now() + days * 86_400_000), assignedById: s.user.id } });
  const why = str(formData, "note", 1000);
  const label = (c.guide as { coachFor?: string } | null)?.coachFor;
  await db.academyCoaching.create({ data: { userId, coachId: s.user.id, courseId: c.id, note: `Reassigned ${c.title}${label ? ` (${label})` : ""}.${why ? ` ${why}` : ""}` } });
  refresh();
  redirect(withMsg(ret, "ok", `${c.title} reassigned`));
}

// ───────────── Owner/Admin ─────────────

async function admin() {
  const s = await me();
  if (!canManageAcademy(s.user.role.key)) redirect("/academy");
  return s;
}

/** Certification requirements and the comprehensive final exam (question count, pass mark). */
export async function saveProgramAction(formData: FormData) {
  const s = await admin();
  const id = str(formData, "id", 40);
  const p = await db.academyProgram.findUnique({ where: { id } });
  if (!p) redirect("/academy/manage");
  const old = asSim(p.requirements);
  const requirements = {
    ...Object.fromEntries(REQ_KEYS.map((k) => [k, formData.get(`req_${k}`) === "on"])),
    simPass: Math.min(100, Math.max(1, Math.round(Number(formData.get("simPass")) || old.simPass))),
    simMin: Math.min(100, Math.max(0, Math.round(Number(formData.get("simMin") ?? old.simMin)))),
    simRequired: formData.get("simForm") ? formData.getAll("simRequired").map((x) => String(x).slice(0, 20)) : old.simRequired,
    // Courses that count toward the certificate: unchecked ones are optional (kept when the form doesn't send the list).
    optionalCourses: formData.get("courseForm") ? formData.getAll("courseKey").map(String).filter((k) => !formData.getAll("courseRequired").includes(k)) : optionalCourseKeys(p.requirements),
    optionalSet: true,
  };
  // Course practical requirements (Course 13): simulations to complete and to pass for the course certificate.
  for (const cid of formData.getAll("practicalCourse").map(String)) {
    const c = await db.academyCourse.findUnique({ where: { id: cid }, select: { guide: true } });
    const g = (c?.guide ?? {}) as Record<string, unknown>;
    const pr = (g.practical ?? {}) as { sims?: string[] };
    if (!pr.sims?.length) continue;
    const complete = Math.min(pr.sims.length, Math.max(0, Math.round(Number(formData.get(`practicalComplete_${cid}`)) || 0)));
    const pass = formData.getAll(`practicalPass_${cid}`).map(String).filter((k) => pr.sims!.includes(k));
    await db.academyCourse.update({ where: { id: cid }, data: { guide: { ...g, practical: { ...pr, complete, pass } } } });
  }
  await audit(s.user.id, "academy_program", id, "settings", { from: p.requirements, to: requirements, finalDraw: formData.get("finalDraw"), finalPass: formData.get("finalPass") });
  await db.academyProgram.update({ where: { id }, data: {
    requirements, finalDraw: Math.min(200, Math.max(5, Math.round(Number(formData.get("finalDraw")) || p.finalDraw))),
    finalPass: Math.min(100, Math.max(1, Math.round(Number(formData.get("finalPass")) || p.finalPass))),
  } });
  refresh();
  redirect(`/academy/p/${p.key}/manage?ok=Saved`);
}

/** Edit (or add) a Quick Reference resource. The discount calculator's math is fixed; only its note is editable. */
export async function saveReferenceAction(formData: FormData) {
  await admin();
  const id = str(formData, "id", 40), programId = str(formData, "programId", 40);
  const p = await db.academyProgram.findUnique({ where: { id: programId } });
  if (!p) redirect("/academy/manage");
  const data = { title: str(formData, "title", 120) || "Untitled", emoji: str(formData, "emoji", 8) || "📄", body: str(formData, "body", 20_000) };
  if (id) await db.academyReference.update({ where: { id }, data });
  else {
    const last = await db.academyReference.aggregate({ where: { programId }, _max: { order: true } });
    await db.academyReference.create({ data: { ...data, programId, kind: "text", order: (last._max.order ?? 0) + 1 } });
  }
  refresh();
  redirect(`/academy/p/${p.key}/manage?ok=Quick+Reference+saved`);
}

export async function deleteReferenceAction(formData: FormData) {
  await admin();
  const r = await db.academyReference.findUnique({ where: { id: str(formData, "id", 40) } });
  const p = r?.programId ? await db.academyProgram.findUnique({ where: { id: r.programId } }) : null;
  if (r && r.kind === "text") await db.academyReference.delete({ where: { id: r.id } });
  refresh();
  redirect(p ? `/academy/p/${p.key}/manage?ok=Removed` : "/academy/manage");
}
