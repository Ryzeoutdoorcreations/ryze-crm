"use server";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { cleanQuiz, cleanResources, cleanSteps, gradeQuiz, isAudience, isSkill, isStatus } from "@/lib/academy";
import { asQuiz, canManageAcademy, learnerCourseWhere, maybeCertify, resetCourse } from "@/lib/academy-server";
import { drawSize, gradeDrawn, maybeCertifyProgram, programStatus } from "@/lib/academy-program";

async function me() {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}
async function admin() {
  const s = await me();
  if (!canManageAcademy(s.user.role.key)) redirect("/academy");
  return s;
}
const str = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const json = (v: unknown) => v as Prisma.InputJsonValue;
const refresh = () => revalidatePath("/academy", "layout");

// ───────────── Learners ─────────────

/** Mark a lesson without a quiz as done (or not done). */
export async function completeLessonAction(formData: FormData) {
  const s = await me();
  const id = str(formData, "lesson", 40);
  const l = await db.academyLesson.findFirst({ where: { id, module: { course: learnerCourseWhere(s) } }, select: { id: true, quiz: true, module: { select: { courseId: true } } } });
  if (!l) redirect("/academy");
  if (formData.get("undo")) await db.academyProgress.deleteMany({ where: { userId: s.user.id, lessonId: id } });
  else if (!asQuiz(l.quiz)) {
    await db.academyProgress.upsert({ where: { userId_lessonId: { userId: s.user.id, lessonId: id } }, update: {}, create: { userId: s.user.id, lessonId: id } });
    await maybeCertify(s.user.id, l.module.courseId);
  }
  refresh();
  const next = str(formData, "next", 40);
  redirect(next && !formData.get("undo") ? `/academy/lesson/${next}` : `/academy/lesson/${id}`);
}

export type QuizResult = { score: number; right: number; total: number; passed: boolean; pass: number; results: { correct: boolean; answer: number | null; explain?: string }[]; certified: boolean };

/**
 * Grade a lesson knowledge check or a course final exam. Answers are checked here, never in the browser.
 * Lesson checks need every answer right (David 2026-12-06: the correct answer is required to finish the lesson);
 * final exams use the course pass mark. The right answer of a missed question is only sent back once the quiz is
 * passed, so the learner retries the missed ones without being shown the answer first. Every try is saved
 * (AcademyAttempt), so the first answer and the wrong tries stay on record.
 */
export async function submitQuizAction(target: { lessonId?: string; courseId?: string; programId?: string; lessonIds?: string[] }, answers: number[]): Promise<QuizResult | { error: string }> {
  const s = await me();
  if (target.lessonIds) return submitDrawn(s, target, answers);
  const where = learnerCourseWhere(s);
  let quiz = null, courseId = "", pass = 80;
  if (target.lessonId) {
    const l = await db.academyLesson.findFirst({ where: { id: target.lessonId, module: { course: where } }, select: { quiz: true, module: { select: { course: { select: { id: true } } } } } });
    quiz = asQuiz(l?.quiz); courseId = l?.module.course.id ?? ""; pass = 100;
  } else if (target.courseId) {
    const c = await db.academyCourse.findFirst({ where: { id: target.courseId, ...where }, select: { id: true, exam: true, passScore: true } });
    quiz = asQuiz(c?.exam); courseId = c?.id ?? ""; pass = c?.passScore ?? 80;
  }
  if (!quiz || !courseId) return { error: "That quiz isn't available." };
  const clean = quiz.questions.map((_, i) => (Number.isInteger(answers[i]) ? answers[i] : -1));
  const g = gradeQuiz(quiz, clean);
  const passed = g.score >= pass;
  await db.academyAttempt.create({ data: { userId: s.user.id, lessonId: target.lessonId ?? null, courseId: target.lessonId ? null : courseId, score: g.score, passed, answers: clean } });
  if (passed && target.lessonId) await db.academyProgress.upsert({ where: { userId_lessonId: { userId: s.user.id, lessonId: target.lessonId } }, update: {}, create: { userId: s.user.id, lessonId: target.lessonId } });
  const cert = passed ? await maybeCertify(s.user.id, courseId) : null;
  refresh();
  return { ...g, passed, pass, certified: !!cert, results: quiz.questions.map((q, i) => {
    const correct = clean[i] === q.answer;
    return correct || passed ? { correct, answer: q.answer, explain: q.explain } : { correct, answer: null };
  }) };
}

/**
 * A final assessment drawn from lesson checks: a course's (examDraw > 0) or a program's comprehensive final.
 * The questions were drawn when the page opened; here each answer is checked against its lesson's own check, the
 * number of questions must match the draw size and every question must belong to that course or program.
 * Missed answers are never revealed on a fail (the learner takes a freshly drawn test instead).
 */
async function submitDrawn(s: Awaited<ReturnType<typeof me>>, target: { courseId?: string; programId?: string; lessonIds?: string[] }, answers: number[]): Promise<QuizResult | { error: string }> {
  const where = learnerCourseWhere(s);
  const ids = (target.lessonIds ?? []).slice(0, 200).map((x) => String(x).slice(0, 40));
  let courseIds: string[] = [], n = 0, pass = 90, courseId: string | null = null, programId: string | null = null;
  if (target.programId) {
    const p = await db.academyProgram.findUnique({ where: { id: target.programId } });
    if (!p) return { error: "That assessment isn't available." };
    courseIds = (await db.academyCourse.findMany({ where: { categoryId: p.categoryId, ...where }, select: { id: true } })).map((c) => c.id);
    const st = await programStatus(s.user.id, p);
    if (st.done < st.lessons) return { error: "Finish every lesson first." };
    n = p.finalDraw; pass = p.finalPass; programId = p.id;
  } else if (target.courseId) {
    const c = await db.academyCourse.findFirst({ where: { id: target.courseId, ...where }, select: { id: true, examDraw: true, passScore: true } });
    if (!c || c.examDraw <= 0) return { error: "That assessment isn't available." };
    courseIds = [c.id]; n = c.examDraw; pass = c.passScore; courseId = c.id;
  }
  if (!courseIds.length) return { error: "That assessment isn't available." };
  const size = await drawSize(courseIds, n);
  if (ids.length !== size || new Set(ids).size !== ids.length) return { error: "This test changed. Reload the page for a new one." };
  const g = await gradeDrawn(ids.map((lessonId, i) => ({ lessonId, choice: Number.isInteger(answers[i]) ? answers[i] : -1 })), courseIds);
  if (!g.valid) return { error: "This test changed. Reload the page for a new one." };
  const passed = g.score >= pass;
  await db.academyAttempt.create({ data: { userId: s.user.id, courseId, programId, score: g.score, passed, answers: json(ids.map((lessonId, i) => ({ lessonId, choice: answers[i] ?? -1 }))) } });
  let certified = false;
  if (passed && courseId) certified = !!(await maybeCertify(s.user.id, courseId));
  if (passed && courseId) {
    const prog = await db.academyCourse.findUnique({ where: { id: courseId }, select: { categoryId: true } }).then((c) => c && db.academyProgram.findUnique({ where: { categoryId: c.categoryId } }));
    if (prog) await maybeCertifyProgram(s.user.id, prog.id);
  }
  if (passed && programId) certified = !!(await maybeCertifyProgram(s.user.id, programId));
  refresh();
  return { score: g.score, right: g.right, total: g.total, passed, pass, certified,
    results: g.results.map((r) => (passed || r.correct ? { correct: r.correct, answer: passed ? r.answer : null, explain: passed ? r.explain : undefined } : { correct: false, answer: null })) };
}

// ───────────── Categories ─────────────

export async function saveCategoryAction(formData: FormData) {
  const s = await admin();
  void s;
  const id = str(formData, "id", 40);
  const data = { name: str(formData, "name", 80) || "New category", emoji: str(formData, "emoji", 8) || "📘", description: str(formData, "description", 300),
    color: /^#[0-9a-f]{6}$/i.test(str(formData, "color", 7)) ? str(formData, "color", 7) : "#6d28d9", archived: formData.get("archived") === "on" };
  if (id) await db.academyCategory.update({ where: { id }, data });
  else {
    const last = await db.academyCategory.aggregate({ _max: { order: true } });
    const base = data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "category";
    let slug = base, n = 1;
    while (await db.academyCategory.findUnique({ where: { slug } })) slug = `${base}-${++n}`;
    await db.academyCategory.create({ data: { ...data, slug, order: (last._max.order ?? 0) + 1 } });
  }
  refresh();
  redirect("/academy/manage?ok=Category+saved");
}

type Orderable = "academyCategory" | "academyCourse" | "academyModule" | "academyLesson";
/** Move one row up or down among its siblings (orders renumbered 0..n). */
async function move(model: Orderable, id: string, dir: number, parent: Record<string, string> | null) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const m = (db as any)[model];
  const rows: { id: string }[] = await m.findMany({ where: parent ?? {}, orderBy: [{ order: "asc" }, { id: "asc" }], select: { id: true } });
  const i = rows.findIndex((r) => r.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= rows.length) return;
  [rows[i], rows[j]] = [rows[j], rows[i]];
  await db.$transaction(rows.map((r, k) => m.update({ where: { id: r.id }, data: { order: k } })));
}

export async function moveAction(formData: FormData) {
  await admin();
  const kind = str(formData, "kind", 20), id = str(formData, "id", 40), dir = formData.get("dir") === "up" ? -1 : 1;
  if (kind === "category") await move("academyCategory", id, dir, null);
  if (kind === "course") { const c = await db.academyCourse.findUnique({ where: { id }, select: { categoryId: true } }); if (c) await move("academyCourse", id, dir, { categoryId: c.categoryId }); }
  if (kind === "module") { const x = await db.academyModule.findUnique({ where: { id }, select: { courseId: true } }); if (x) await move("academyModule", id, dir, { courseId: x.courseId }); }
  if (kind === "lesson") { const x = await db.academyLesson.findUnique({ where: { id }, select: { moduleId: true } }); if (x) await move("academyLesson", id, dir, { moduleId: x.moduleId }); }
  refresh();
  redirect(str(formData, "ret", 200) || "/academy/manage");
}

// ───────────── Courses ─────────────

export async function createCourseAction(formData: FormData) {
  const s = await admin();
  const categoryId = str(formData, "categoryId", 40);
  const cat = await db.academyCategory.findUnique({ where: { id: categoryId }, select: { id: true } });
  if (!cat) redirect("/academy/manage");
  const last = await db.academyCourse.aggregate({ where: { categoryId }, _max: { order: true } });
  const c = await db.academyCourse.create({ data: { categoryId, title: str(formData, "title", 120) || "New course", status: "draft", order: (last._max.order ?? -1) + 1, createdById: s.user.id,
    modules: { create: { title: "Module 1", order: 0 } } } });
  refresh();
  redirect(`/academy/manage/course/${c.id}`);
}

export async function saveCourseAction(formData: FormData) {
  await admin();
  const id = str(formData, "id", 40);
  const status = str(formData, "status", 20), audience = str(formData, "audience", 20);
  const categoryId = str(formData, "categoryId", 40);
  const pass = Math.min(100, Math.max(0, Number(formData.get("passScore")) || 80));
  await db.academyCourse.update({ where: { id }, data: {
    title: str(formData, "title", 120) || "Untitled course", summary: str(formData, "summary", 400), emoji: str(formData, "emoji", 8) || "📘",
    ...(isStatus(status) ? { status } : {}), ...(isAudience(audience) ? { audience } : {}),
    ...(categoryId && (await db.academyCategory.findUnique({ where: { id: categoryId } })) ? { categoryId } : {}),
    passScore: pass, certificate: formData.get("certificate") === "on",
    ...(formData.has("examDraw") ? { examDraw: Math.min(100, Math.max(0, Math.round(Number(formData.get("examDraw")) || 0))) } : {}),
  } });
  refresh();
  redirect(`/academy/manage/course/${id}?ok=Saved`);
}

export async function setCourseStatusAction(formData: FormData) {
  await admin();
  const id = str(formData, "id", 40), status = str(formData, "status", 20);
  if (isStatus(status)) await db.academyCourse.update({ where: { id }, data: { status } });
  refresh();
  redirect(str(formData, "ret", 200) || `/academy/manage/course/${id}`);
}

export async function deleteCourseAction(formData: FormData) {
  await admin();
  const id = str(formData, "id", 40);
  if (str(formData, "confirm", 20).toUpperCase() !== "DELETE") redirect(`/academy/manage/course/${id}?err=Type+DELETE+to+delete+the+course`);
  await db.academyCourse.delete({ where: { id } });
  refresh();
  redirect("/academy/manage?ok=Course+deleted");
}

export async function saveExamAction(courseId: string, raw: unknown) {
  await admin();
  const quiz = cleanQuiz(raw);
  await db.academyCourse.update({ where: { id: courseId }, data: { exam: quiz ? json(quiz) : (null as unknown as Prisma.InputJsonValue) } });
  refresh();
  return { ok: true, count: quiz?.questions.length ?? 0 };
}

// ───────────── Modules ─────────────

export async function addModuleAction(formData: FormData) {
  await admin();
  const courseId = str(formData, "courseId", 40);
  const last = await db.academyModule.aggregate({ where: { courseId }, _max: { order: true } });
  await db.academyModule.create({ data: { courseId, title: str(formData, "title", 120) || "New module", order: (last._max.order ?? -1) + 1 } });
  refresh();
  redirect(`/academy/manage/course/${courseId}`);
}

export async function saveModuleAction(formData: FormData) {
  await admin();
  const id = str(formData, "id", 40);
  const m = await db.academyModule.update({ where: { id }, data: { title: str(formData, "title", 120) || "Module", summary: str(formData, "summary", 300) } });
  refresh();
  redirect(`/academy/manage/course/${m.courseId}`);
}

export async function deleteModuleAction(formData: FormData) {
  await admin();
  const id = str(formData, "id", 40);
  const m = await db.academyModule.findUnique({ where: { id }, select: { courseId: true, _count: { select: { lessons: true } } } });
  if (!m) redirect("/academy/manage");
  if (m._count.lessons) redirect(`/academy/manage/course/${m.courseId}?err=Move+or+delete+its+lessons+first`);
  await db.academyModule.delete({ where: { id } });
  refresh();
  redirect(`/academy/manage/course/${m.courseId}`);
}

// ───────────── Lessons ─────────────

export async function addLessonAction(formData: FormData) {
  const s = await admin();
  const moduleId = str(formData, "moduleId", 40);
  const last = await db.academyLesson.aggregate({ where: { moduleId }, _max: { order: true } });
  const l = await db.academyLesson.create({ data: { moduleId, title: str(formData, "title", 140) || "New lesson", order: (last._max.order ?? -1) + 1, approval: "pending", updatedById: s.user.id,
    steps: json([{ title: "", body: "" }]) } });
  refresh();
  redirect(`/academy/manage/lesson/${l.id}`);
}

export type LessonDraft = { id: string; title: string; emoji: string; summary: string; minutes: number; moduleId: string; steps: unknown; resources: unknown; quiz: unknown; approval: string };

export async function saveLessonAction(d: LessonDraft) {
  const s = await admin();
  const steps = cleanSteps(d.steps);
  const quiz = cleanQuiz(d.quiz);
  const prev = await db.academyLesson.findUnique({ where: { id: d.id }, select: { approval: true, moduleId: true } });
  if (!prev) return { error: "That lesson was deleted." };
  const mod = d.moduleId && d.moduleId !== prev.moduleId ? await db.academyModule.findUnique({ where: { id: d.moduleId }, select: { id: true } }) : null;
  const approve = d.approval === "approved";
  await db.academyLesson.update({ where: { id: d.id }, data: {
    title: String(d.title ?? "").trim().slice(0, 140) || "Untitled lesson", emoji: String(d.emoji ?? "").trim().slice(0, 8) || "📘",
    summary: String(d.summary ?? "").trim().slice(0, 300), minutes: Math.min(120, Math.max(1, Math.round(Number(d.minutes) || 3))),
    steps: json(steps.length ? steps : [{ title: "", body: "" }]), resources: json(cleanResources(d.resources)), quiz: quiz ? json(quiz) : (null as unknown as Prisma.InputJsonValue),
    approval: approve ? "approved" : "pending", ...(approve && prev.approval !== "approved" ? { approvedById: s.user.id, approvedAt: new Date() } : {}),
    ...(approve ? {} : { approvedAt: null, approvedById: null }),
    ...(mod ? { moduleId: mod.id, order: 999 } : {}), updatedById: s.user.id,
  } });
  refresh();
  return { ok: true };
}

export async function approveLessonAction(formData: FormData) {
  const s = await admin();
  const id = str(formData, "id", 40), approve = formData.get("approve") === "1";
  await db.academyLesson.update({ where: { id }, data: approve ? { approval: "approved", approvedById: s.user.id, approvedAt: new Date() } : { approval: "pending", approvedById: null, approvedAt: null } });
  refresh();
  redirect(str(formData, "ret", 200) || `/academy/lesson/${id}`);
}

export async function deleteLessonAction(formData: FormData) {
  await admin();
  const id = str(formData, "id", 40);
  const l = await db.academyLesson.findUnique({ where: { id }, select: { module: { select: { courseId: true } } } });
  if (!l) redirect("/academy/manage");
  await db.academyLesson.delete({ where: { id } });
  refresh();
  redirect(`/academy/manage/course/${l.module.courseId}?ok=Lesson+deleted`);
}

// ───────────── Assignments ─────────────

export async function addAssignmentAction(formData: FormData) {
  const s = await admin();
  const courseId = str(formData, "courseId", 40);
  const who = str(formData, "who", 60); // role:<key> or user:<id>
  const days = Number(formData.get("dueDays"));
  const dueDate = str(formData, "dueAt", 10);
  const [kind, key] = who.split(":");
  if (!key || (kind !== "role" && kind !== "user")) redirect(`/academy/manage/course/${courseId}?err=Pick+a+role+or+person`);
  const dueAt = /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? new Date(`${dueDate}T23:59:00-07:00`) : null;
  await db.academyAssignment.create({ data: { courseId, assignedById: s.user.id, ...(kind === "role" ? { roleKey: key } : { userId: key }),
    dueDays: !dueAt && Number.isFinite(days) && days > 0 ? Math.round(days) : null, dueAt } });
  refresh();
  const ret = str(formData, "ret", 120);
  redirect(ret.startsWith("/academy/team/") ? `${ret}?ok=Assigned` : `/academy/manage/course/${courseId}?ok=Assigned`);
}

/**
 * Reset one person's progress in a course so they take it again (David 2026-12-06: reset or reassign training).
 * Their finished lessons and certificate for it are cleared; every quiz try stays on record (AcademyAttempt).
 */
export async function resetCourseAction(formData: FormData) {
  const s = await admin();
  const userId = str(formData, "userId", 40), courseId = str(formData, "courseId", 40);
  await resetCourse(userId, courseId, s.user.id);
  refresh();
  redirect(`/academy/team/${userId}?ok=Training+reset`);
}

export async function removeAssignmentAction(formData: FormData) {
  await admin();
  const id = str(formData, "id", 40);
  const a = await db.academyAssignment.delete({ where: { id } });
  refresh();
  redirect(`/academy/manage/course/${a.courseId}?ok=Assignment+removed`);
}

// ───────────── Roleplay scenarios ─────────────

export async function saveScenarioAction(formData: FormData) {
  await admin();
  const id = str(formData, "id", 40);
  const focus = str(formData, "focus", 20);
  const prevSc = id ? await db.academyScenario.findUnique({ where: { id }, select: { kind: true, courseId: true } }) : null;
  const isSim = prevSc?.kind === "simulation";
  const data = { title: str(formData, "title", 120) || "New customer", persona: str(formData, "persona", 3000), focus: isSkill(focus) ? focus : "full",
    difficulty: Math.min(3, Math.max(1, Number(formData.get("difficulty")) || 2)), active: formData.get("active") === "on",
    ...(formData.has("objective") ? {
      objective: str(formData, "objective", 1000), expected: str(formData, "expected", 1000), wordTrack: str(formData, "wordTrack", 2000),
      criteria: str(formData, "criteria", 4000), mistakes: str(formData, "mistakes", 4000), aiEnabled: formData.get("aiEnabled") === "on",
      courseId: isSim ? prevSc!.courseId : (await db.academyCourse.findUnique({ where: { id: str(formData, "courseId", 40) || "-" }, select: { id: true } }))?.id ?? null,
    } : {}),
    ...(isSim && formData.has("opening") ? {
      level: str(formData, "level", 40), style: str(formData, "style", 60), investment: Math.round(Number(formData.get("investment"))) || null,
      opening: str(formData, "opening", 1000), hidden: str(formData, "hidden", 3000), outcome: str(formData, "outcome", 1000), inHome: formData.get("inHome") === "on",
      stage: formData.get("stage") === "on", rubric: str(formData, "rubric", 20) === "assumptive" ? "assumptive" : "onyx",
      turnLimit: Number(formData.get("turnLimit")) > 0 ? Math.min(60, Math.round(Number(formData.get("turnLimit")))) : null,
    } : {}) };
  if (!data.persona) redirect("/academy/manage/scenarios?err=Describe+the+customer");
  if (id) await db.academyScenario.update({ where: { id }, data });
  else await db.academyScenario.create({ data: { ...data, order: ((await db.academyScenario.aggregate({ _max: { order: true } }))._max.order ?? 0) + 1 } });
  refresh();
  redirect("/academy/manage/scenarios?ok=Saved");
}
