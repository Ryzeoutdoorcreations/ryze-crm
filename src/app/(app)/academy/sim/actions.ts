"use server";
/** Onyx AI Sales Simulator actions (Advanced Sales Mastery Course 12). Authorization is checked here on the server. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { audiencesForSession, teamRolesFor } from "@/lib/academy-server";
import { endSim, isScoring, levelLabel, simPassMark, simSay, startSim } from "@/lib/academy-simulator";
import { maybeCertifyProgram } from "@/lib/academy-program";

async function me() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!audiencesForSession(s).includes("team")) redirect("/academy");
  return s;
}
const str = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);

export async function startSimAction(formData: FormData) {
  const s = await me();
  const r = await startSim(s, str(formData, "scenarioId", 40));
  if ("error" in r) redirect(`${str(formData, "ret", 200) || "/academy"}?err=${encodeURIComponent(r.error ?? "")}`);
  redirect(`/academy/sim/${r.id}`);
}

export async function simSayAction(id: string, text: string, to: "customer" | "mod") {
  const s = await me();
  return simSay(s, id, text, to === "mod" ? "mod" : "customer");
}

export async function endSimAction(id: string) {
  const s = await me();
  const r = await db.academyRoleplay.findFirst({ where: { id, userId: s.user.id, kind: "sim" }, select: { scenarioId: true } });
  if (!r) return { error: "Simulation not found." };
  const res = await endSim(s, id, await simPassMark(r.scenarioId));
  if ("ok" in res) await certifyFor(s.user.id, r.scenarioId);
  revalidatePath("/academy", "layout");
  return res;
}

/** While a simulation is being scored in the background, the page checks back here. */
export async function simStatusAction(id: string): Promise<{ state: "scoring" | "done" | "error"; error?: string }> {
  const s = await me();
  const r = await db.academyRoleplay.findFirst({ where: { id, userId: s.user.id, kind: "sim" }, select: { status: true, endedAt: true, feedback: true } });
  if (!r) return { state: "error", error: "Simulation not found." };
  if (r.endedAt) { revalidatePath("/academy", "layout"); return { state: "done" }; }
  if (isScoring(r)) return { state: "scoring" };
  return { state: "error", error: (r.feedback as { scoreError?: string } | null)?.scoreError ?? "The evaluation didn't finish. Tap End & get scored again." };
}

async function certifyFor(userId: string, scenarioId: string | null) {
  const sc = scenarioId ? await db.academyScenario.findUnique({ where: { id: scenarioId }, select: { courseId: true } }) : null;
  const c = sc?.courseId ? await db.academyCourse.findUnique({ where: { id: sc.courseId }, select: { categoryId: true } }) : null;
  const p = c ? await db.academyProgram.findUnique({ where: { categoryId: c.categoryId } }) : null;
  if (p) await maybeCertifyProgram(userId, p.id);
}

/** Manager: correct an AI assessment (score and pass/fail) with a reason. Every correction is kept and audited. */
export async function reviewSimAction(formData: FormData) {
  const s = await getSession();
  if (!s) redirect("/login");
  const id = str(formData, "id", 40);
  const r = await db.academyRoleplay.findFirst({ where: { id, kind: "sim", endedAt: { not: null } } });
  if (!r) redirect("/academy");
  const u = await db.user.findUnique({ where: { id: r.userId }, select: { role: { select: { key: true } } } });
  const roles = teamRolesFor(s.user.role.key);
  if (r.userId === s.user.id || !u || !(roles === null || roles.includes(u.role.key))) redirect(`/academy/sim/${id}`);
  const note = str(formData, "note", 1000);
  if (!note) redirect(`/academy/sim/${id}?err=${encodeURIComponent("Give a reason for the correction")}`);
  const raw = Number(formData.get("score"));
  const score = Number.isFinite(raw) && String(formData.get("score") ?? "").trim() !== "" ? Math.max(0, Math.min(100, Math.round(raw))) : r.score;
  const passed = formData.get("passed") === "1";
  const entry = { by: s.user.id, byName: s.user.name, at: new Date().toISOString(), from: { score: r.score, passed: r.passed }, to: { score, passed }, note };
  await db.academyRoleplay.update({ where: { id }, data: { score, passed, status: score == null ? r.status : "completed", review: [...((r.review as object[] | null) ?? []), entry] } });
  await audit(s.user.id, "academy_simulation", id, "review", { from: entry.from, to: entry.to, note, level: score != null ? levelLabel(score) : null });
  await certifyFor(r.userId, r.scenarioId);
  revalidatePath("/academy", "layout");
  redirect(`/academy/sim/${id}?ok=${encodeURIComponent("Assessment corrected")}`);
}

/** Manager: assign a simulation to practice (with a due date); earlier attempts stay. */
export async function assignSimAction(formData: FormData) {
  const s = await getSession();
  if (!s) redirect("/login");
  const userId = str(formData, "userId", 40), scenarioId = str(formData, "scenarioId", 40);
  const ret = str(formData, "ret", 300).startsWith("/academy") ? str(formData, "ret", 300) : `/academy/team/${userId}`;
  const u = await db.user.findUnique({ where: { id: userId }, select: { role: { select: { key: true } } } });
  const roles = teamRolesFor(s.user.role.key);
  if (!u || (userId === s.user.id && roles !== null) || !(roles === null || roles.includes(u.role.key))) redirect("/academy");
  const sc = await db.academyScenario.findFirst({ where: { id: scenarioId, kind: "simulation", active: true }, select: { id: true, key: true, title: true } });
  if (!sc) redirect(ret);
  const days = Math.min(90, Math.max(1, Number(formData.get("days")) || 7));
  const c = await db.academyCoaching.create({ data: { userId, coachId: s.user.id, scenarioId: sc.id, kind: "sim", dueAt: new Date(Date.now() + days * 86_400_000),
    note: `Practice simulation ${sc.key} — ${sc.title}.${str(formData, "note", 500) ? ` ${str(formData, "note", 500)}` : ""}` } });
  await audit(s.user.id, "academy_coaching", c.id, "assign_simulation", { userId, scenario: sc.key, days });
  revalidatePath("/academy", "layout");
  redirect(`${ret}${ret.includes("?") ? "&" : "?"}ok=${encodeURIComponent(`${sc.key} assigned`)}`);
}
