/**
 * Ryze Academy on the server: who can see and edit what, assignments and due dates, progress, certificates and search.
 * Content types and text helpers are in ./academy.ts (client-safe); the starting content is in ./academy-seed.ts.
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { can, canSeeCosts, type PermissionMap } from "@/lib/permissions";
import { CONFIRM, type AcademyStep, type Audience, type Quiz } from "@/lib/academy";
import type { getSession } from "@/lib/auth";

export type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;

/** Owner and Admin build and edit the Academy. */
export const canManageAcademy = (roleKey: string) => roleKey === "owner" || roleKey === "general_manager";

/** Who each manager role follows on the team dashboard (Owner/Admin: everyone). */
const MANAGES: Record<string, string[]> = {
  sales_manager: ["sales_rep", "setter", "sales_manager"],
  production_manager: ["installer", "pergola_installer", "production_manager"],
  events_manager: ["event_staff", "events_manager"],
  marketing_manager: ["event_staff", "marketing_manager"],
};
/** null = everyone; [] = nobody. */
export const teamRolesFor = (roleKey: string): string[] | null => (canManageAcademy(roleKey) ? null : MANAGES[roleKey] ?? []);
export const canSeeTeam = (roleKey: string) => teamRolesFor(roleKey)?.length !== 0;

/** Audiences this person can open. "team" = sees customer prices; "managers" = sees costs. */
export function audiencesFor(perms: PermissionMap): Audience[] {
  const a: Audience[] = ["everyone"];
  if (can(perms, "quotes") || can(perms, "pipeline") || can(perms, "financials")) a.push("team");
  if (canSeeCosts(perms)) a.push("managers");
  return a;
}
export const audiencesForSession = (s: Session) => (canManageAcademy(s.user.role.key) ? (["everyone", "team", "managers"] as Audience[]) : audiencesFor(s.perms));

/** The courses a learner may open: published, in a live category, for their audience. */
export const learnerCourseWhere = (s: Session): Prisma.AcademyCourseWhereInput => ({
  status: "published", category: { archived: false }, audience: { in: audiencesForSession(s) },
});

export const asSteps = (v: unknown) => (Array.isArray(v) ? (v as AcademyStep[]) : []);
export const asQuiz = (v: unknown): Quiz | null => (v && typeof v === "object" && Array.isArray((v as Quiz).questions) && (v as Quiz).questions.length ? (v as Quiz) : null);

const DAY = 86_400_000;

export type MyAssignment = { courseId: string; dueAt: Date | null; assignedAt: Date; required: boolean };

/** Courses assigned to this person (their own + their role's), earliest due date wins. */
export async function assignmentsFor(user: { id: string; createdAt: Date; role: { key: string } }) {
  const rows = await db.academyAssignment.findMany({
    where: { OR: [{ userId: user.id }, { roleKey: user.role.key }], course: { status: "published" } },
    select: { courseId: true, dueAt: true, dueDays: true, createdAt: true, roleKey: true },
  });
  const by = new Map<string, MyAssignment>();
  for (const r of rows) {
    const start = r.roleKey ? new Date(Math.max(user.createdAt.getTime(), r.createdAt.getTime())) : r.createdAt;
    const due = r.dueAt ?? (r.dueDays != null ? new Date(start.getTime() + r.dueDays * DAY) : null);
    const prev = by.get(r.courseId);
    if (!prev || (due && (!prev.dueAt || due < prev.dueAt))) by.set(r.courseId, { courseId: r.courseId, dueAt: due, assignedAt: start, required: true });
  }
  return [...by.values()];
}

export type CourseProgress = { lessons: number; done: number; pct: number; certified: Date | null; examPassed: boolean; hasExam: boolean };

/** Progress for many courses for one person. */
export async function progressFor(userId: string, courseIds: string[]): Promise<Map<string, CourseProgress>> {
  const out = new Map<string, CourseProgress>();
  if (!courseIds.length) return out;
  const [lessons, done, certs, courses, exams] = await Promise.all([
    db.academyLesson.findMany({ where: { module: { courseId: { in: courseIds } } }, select: { id: true, module: { select: { courseId: true } } } }),
    db.academyProgress.findMany({ where: { userId, lesson: { module: { courseId: { in: courseIds } } } }, select: { lessonId: true } }),
    db.academyCertificate.findMany({ where: { userId, courseId: { in: courseIds } }, select: { courseId: true, issuedAt: true } }),
    db.academyCourse.findMany({ where: { id: { in: courseIds } }, select: { id: true, exam: true, examDraw: true } }),
    db.academyAttempt.findMany({ where: { userId, courseId: { in: courseIds }, passed: true }, select: { courseId: true, createdAt: true } }),
  ]);
  const resets = await db.academyReset.findMany({ where: { userId, courseId: { in: courseIds } }, select: { courseId: true, createdAt: true } });
  const doneSet = new Set(done.map((d) => d.lessonId));
  for (const id of courseIds) out.set(id, { lessons: 0, done: 0, pct: 0, certified: null, examPassed: false, hasExam: false });
  for (const l of lessons) { const p = out.get(l.module.courseId)!; p.lessons++; if (doneSet.has(l.id)) p.done++; }
  for (const c of courses) out.get(c.id)!.hasExam = c.examDraw > 0 || !!asQuiz(c.exam);
  for (const e of exams) if (e.courseId && !resets.some((r) => r.courseId === e.courseId && r.createdAt > e.createdAt)) out.get(e.courseId)!.examPassed = true;
  for (const c of certs) out.get(c.courseId)!.certified = c.issuedAt;
  for (const p of out.values()) {
    const parts = p.lessons + (p.hasExam ? 1 : 0);
    p.pct = p.certified ? 100 : parts ? Math.round(((p.done + (p.examPassed ? 1 : 0)) / parts) * 100) : 0;
  }
  return out;
}

/** Gives the certificate when every lesson is done (quizzes passed) and the final exam, if any, is passed. */
export async function maybeCertify(userId: string, courseId: string) {
  const c = await db.academyCourse.findUnique({ where: { id: courseId }, select: { certificate: true, exam: true, guide: true } });
  if (!c?.certificate) return null;
  const p = (await progressFor(userId, [courseId])).get(courseId)!;
  if (p.certified || !p.lessons || p.done < p.lessons || (p.hasExam && !p.examPassed)) return null;
  // Course practical requirement (Course 13): Onyx simulations completed and passed, as management configured.
  const pr = await practicalStatus(userId, c.guide);
  if (pr && !pr.ok) return null;
  const best = p.hasExam ? await db.academyAttempt.findFirst({ where: { userId, courseId, passed: true }, orderBy: { score: "desc" }, select: { score: true } }) : null;
  return db.academyCertificate.upsert({ where: { userId_courseId: { userId, courseId } }, update: {}, create: { userId, courseId, score: best?.score ?? null } });
}

/** Where someone stands on a course's practical requirement (null when the course has none). */
export async function practicalStatus(userId: string, guide: unknown) {
  const pr = (guide && typeof guide === "object" ? (guide as { practical?: { sims?: string[]; complete?: number; pass?: string[] } }).practical : null) ?? null;
  if (!pr?.sims?.length) return null;
  const sims = await db.academyScenario.findMany({ where: { key: { in: pr.sims }, kind: "simulation" }, select: { id: true, key: true } });
  const runs = sims.length ? await db.academyRoleplay.findMany({ where: { userId, kind: "sim", scenarioId: { in: sims.map((x) => x.id) }, endedAt: { not: null } }, select: { scenarioId: true, status: true, passed: true } }) : [];
  const keyOf = new Map(sims.map((x) => [x.id, x.key!]));
  const completed = [...new Set(runs.filter((r) => r.status === "completed").map((r) => keyOf.get(r.scenarioId!)!))];
  const passed = [...new Set(runs.filter((r) => r.passed).map((r) => keyOf.get(r.scenarioId!)!))];
  const need = Math.min(pr.complete ?? pr.sims.length, pr.sims.length);
  const missingPass = (pr.pass ?? []).filter((k) => !passed.includes(k));
  return { total: pr.sims.length, need, completed, passed, missingPass, ok: completed.length >= need && !missingPass.length };
}

/** A course's final exam: drawn from its own lesson checks (examDraw), else the written exam. */
export const courseHasExam = (c: { exam: unknown; examDraw: number }) => c.examDraw > 0 || !!asQuiz(c.exam);

/** Lessons in course order, for next/previous and the outline. */
export async function courseOutline(courseId: string) {
  return db.academyModule.findMany({
    where: { courseId }, orderBy: [{ order: "asc" }, { id: "asc" }],
    select: { id: true, title: true, summary: true, order: true, lessons: { orderBy: [{ order: "asc" }, { id: "asc" }], select: { id: true, title: true, emoji: true, minutes: true, approval: true, quiz: true, summary: true } } },
  });
}

/**
 * Knowledge base search over lessons in published courses this person can open. Approved lessons rank first;
 * pending ones are returned flagged, with their "TO CONFIRM" notes left out.
 */
export async function searchAcademy(s: Session, query: string, take = 20) {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));
  if (!words.length) return [];
  const rows = await db.academyLesson.findMany({
    where: { module: { course: learnerCourseWhere(s) } },
    select: { id: true, title: true, emoji: true, summary: true, steps: true, approval: true,
      module: { select: { title: true, course: { select: { id: true, title: true, category: { select: { name: true, emoji: true } } } } } } },
  });
  return rows.map((l) => {
    const steps = asSteps(l.steps);
    const head = `${l.title} ${l.summary}`.toLowerCase();
    const body = steps.map((x) => `${x.title} ${x.body}`).join(" ").toLowerCase();
    const course = l.module.course.title.toLowerCase();
    const score = words.reduce((n, w) => n + (head.includes(w) ? 4 : 0) + (course.includes(w) ? 2 : 0) + (body.includes(w) ? 1 : 0), 0) + (l.approval === "approved" ? 0.5 : 0);
    const hit = steps.find((x) => words.some((w) => `${x.title} ${x.body}`.toLowerCase().includes(w)));
    const snippet = hit ? `${hit.title}: ${hit.body.split(/\n\s*\n/).filter((p) => !p.trim().startsWith(CONFIRM)).join(" ").replace(/\*\*/g, "")}`.slice(0, 220) : l.summary;
    return { id: l.id, title: l.title, emoji: l.emoji, summary: l.summary, approval: l.approval, steps, score, snippet,
      course: l.module.course.title, courseId: l.module.course.id, category: `${l.module.course.category.emoji} ${l.module.course.category.name}` };
  }).filter((x) => x.score >= 1).sort((a, b) => b.score - a.score).slice(0, take);
}
const STOP = new Set(["the", "and", "how", "what", "for", "you", "our", "with", "does", "can", "are", "when", "who", "why", "this", "that", "from", "into", "about", "ryze", "should", "would", "much"]);

export type TeamRow = {
  id: string; name: string; role: string; roleKey: string;
  assigned: number; certified: number; overdue: number; pct: number; avgScore: number | null; certificates: number; lastActive: Date | null;
  courses: { courseId: string; title: string; dueAt: Date | null; pct: number; certified: Date | null; overdue: boolean }[];
};

/** Training numbers for many people at once (team dashboard). */
export async function teamReport(users: { id: string; name: string; createdAt: Date; role: { key: string; name: string } }[]): Promise<TeamRow[]> {
  const ids = users.map((u) => u.id);
  const roleKeys = [...new Set(users.map((u) => u.role.key))];
  const [assigns, courses, lessons, progress, certs, examPasses, attempts] = await Promise.all([
    db.academyAssignment.findMany({ where: { OR: [{ userId: { in: ids } }, { roleKey: { in: roleKeys } }], course: { status: "published" } } }),
    db.academyCourse.findMany({ where: { status: "published" }, select: { id: true, title: true, exam: true, examDraw: true } }),
    db.academyLesson.findMany({ where: { module: { course: { status: "published" } } }, select: { id: true, module: { select: { courseId: true } } } }),
    db.academyProgress.findMany({ where: { userId: { in: ids } }, select: { userId: true, lessonId: true, completedAt: true } }),
    db.academyCertificate.findMany({ where: { userId: { in: ids } }, select: { userId: true, courseId: true, issuedAt: true } }),
    db.academyAttempt.findMany({ where: { userId: { in: ids }, courseId: { not: null }, passed: true }, select: { userId: true, courseId: true, createdAt: true } }),
    db.academyAttempt.findMany({ where: { userId: { in: ids } }, select: { userId: true, lessonId: true, courseId: true, score: true, createdAt: true } }),
  ]);
  const resets = await db.academyReset.findMany({ where: { userId: { in: ids } }, select: { userId: true, courseId: true, createdAt: true } });
  const courseById = new Map(courses.map((c) => [c.id, c]));
  const lessonsBy = new Map<string, string[]>();
  for (const l of lessons) lessonsBy.set(l.module.courseId, [...(lessonsBy.get(l.module.courseId) ?? []), l.id]);
  const now = Date.now();
  return users.map((u) => {
    const done = new Set(progress.filter((p) => p.userId === u.id).map((p) => p.lessonId));
    const myCerts = certs.filter((c) => c.userId === u.id);
    const mine = new Map<string, Date | null>();
    for (const a of assigns.filter((a) => a.userId === u.id || a.roleKey === u.role.key)) {
      const start = a.roleKey ? new Date(Math.max(u.createdAt.getTime(), a.createdAt.getTime())) : a.createdAt;
      const due = a.dueAt ?? (a.dueDays != null ? new Date(start.getTime() + a.dueDays * 86_400_000) : null);
      const prev = mine.get(a.courseId);
      if (!mine.has(a.courseId) || (due && (!prev || due < prev))) mine.set(a.courseId, due);
    }
    const rows = [...mine.entries()].filter(([cid]) => courseById.has(cid)).map(([courseId, dueAt]) => {
      const ls = lessonsBy.get(courseId) ?? [];
      const hasExam = courseById.get(courseId)!.examDraw > 0 || !!asQuiz(courseById.get(courseId)!.exam);
      const passed = examPasses.some((e) => e.userId === u.id && e.courseId === courseId && !resets.some((r) => r.userId === u.id && r.courseId === courseId && r.createdAt > e.createdAt));
      const cert = myCerts.find((c) => c.courseId === courseId)?.issuedAt ?? null;
      const parts = ls.length + (hasExam ? 1 : 0);
      const pct = cert ? 100 : parts ? Math.round(((ls.filter((l) => done.has(l)).length + (passed ? 1 : 0)) / parts) * 100) : 0;
      return { courseId, title: courseById.get(courseId)!.title, dueAt, pct, certified: cert, overdue: !cert && !!dueAt && dueAt.getTime() < now };
    });
    // Best score per quiz, averaged.
    const best = new Map<string, number>();
    for (const a of attempts.filter((a) => a.userId === u.id && (a.lessonId || a.courseId))) { const k = a.lessonId ?? `c:${a.courseId}`; best.set(k, Math.max(best.get(k) ?? 0, a.score)); }
    const scores = [...best.values()];
    const times = [...progress.filter((p) => p.userId === u.id).map((p) => p.completedAt), ...attempts.filter((a) => a.userId === u.id).map((a) => a.createdAt)];
    return {
      id: u.id, name: u.name, role: u.role.name, roleKey: u.role.key, courses: rows,
      assigned: rows.length, certified: rows.filter((r) => r.certified).length, overdue: rows.filter((r) => r.overdue).length,
      pct: rows.length ? Math.round(rows.reduce((n, r) => n + r.pct, 0) / rows.length) : 0,
      avgScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
      certificates: myCerts.length, lastActive: times.length ? new Date(Math.max(...times.map((t) => t.getTime()))) : null,
    };
  });
}

/** People this manager can see on the team dashboard. */
export async function teamUsers(s: Session) {
  const roles = teamRolesFor(s.user.role.key);
  return db.user.findMany({ where: { active: true, deletedAt: null, ...(roles === null ? {} : { role: { key: { in: roles } } }) }, orderBy: { name: "asc" },
    select: { id: true, name: true, createdAt: true, role: { select: { key: true, name: true } } } });
}

export type CheckStats = { answered: number; firstTry: number; wrongTries: number; firstTryPct: number | null };

/**
 * Knowledge check performance per course for one person: lessons answered, right on the first answer, and wrong tries
 * (from every saved AcademyAttempt; nothing is deleted when training is reset, so the history stays).
 */
export async function checkStatsFor(userId: string, courseIds: string[]): Promise<Map<string, CheckStats>> {
  const out = new Map<string, CheckStats>(courseIds.map((id) => [id, { answered: 0, firstTry: 0, wrongTries: 0, firstTryPct: null }]));
  if (!courseIds.length) return out;
  const lessons = await db.academyLesson.findMany({ where: { module: { courseId: { in: courseIds } } }, select: { id: true, module: { select: { courseId: true } } } });
  const courseOf = new Map(lessons.map((l) => [l.id, l.module.courseId]));
  const attempts = await db.academyAttempt.findMany({ where: { userId, lessonId: { in: [...courseOf.keys()] } }, orderBy: { createdAt: "asc" }, select: { lessonId: true, passed: true } });
  const seen = new Set<string>();
  for (const a of attempts) {
    const st = out.get(courseOf.get(a.lessonId!)!)!;
    if (!seen.has(a.lessonId!)) { seen.add(a.lessonId!); st.answered++; if (a.passed) st.firstTry++; }
    if (!a.passed) st.wrongTries++;
  }
  for (const st of out.values()) st.firstTryPct = st.answered ? Math.round((st.firstTry / st.answered) * 100) : null;
  return out;
}

/** When a course was finished: the certificate date, else the last lesson finished once every lesson is done. */
export async function completedOn(userId: string, courseId: string, p: CourseProgress): Promise<Date | null> {
  if (p.certified) return p.certified;
  if (!p.lessons || p.done < p.lessons || (p.hasExam && !p.examPassed)) return null;
  const last = await db.academyProgress.findFirst({ where: { userId, lesson: { module: { courseId } } }, orderBy: { completedAt: "desc" }, select: { completedAt: true } });
  return last?.completedAt ?? null;
}

/**
 * Reset one person's course so they take it again (reset or reassign, David 2026-12-06). Before clearing, what they had
 * (lessons done with dates, the certificate) is saved on the AcademyReset row, and every quiz try stays in
 * AcademyAttempt, so nothing historical is lost.
 */
export async function resetCourse(userId: string, courseId: string, byId: string) {
  const [done, cert] = await Promise.all([
    db.academyProgress.findMany({ where: { userId, lesson: { module: { courseId } } }, select: { lessonId: true, completedAt: true } }),
    db.academyCertificate.findUnique({ where: { userId_courseId: { userId, courseId } } }),
  ]);
  const snapshot = { lessons: done.map((d) => ({ lessonId: d.lessonId, at: d.completedAt.toISOString() })), certificate: cert ? { issuedAt: cert.issuedAt.toISOString(), score: cert.score } : null };
  await db.$transaction([
    db.academyReset.create({ data: { userId, courseId, resetById: byId, snapshot } }),
    db.academyProgress.deleteMany({ where: { userId, lesson: { module: { courseId } } } }),
    db.academyCertificate.deleteMany({ where: { userId, courseId } }),
  ]);
  return snapshot;
}
