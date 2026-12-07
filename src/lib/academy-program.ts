/**
 * Training programs (David 2026-12-06, "Ryze 10-Step Sales Process"): a program sits on one Academy category and adds
 * an overall status, a comprehensive final exam drawn from the courses' own lesson checks, a manager sign-off of
 * roleplay competency, a program certificate, a Quick Reference and a Roleplay Center.
 * Certification requirements are editable by Owner/Admin (AcademyProgram.requirements).
 */
import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { shuffled, type QuizQuestion } from "@/lib/academy";
import { asQuiz, canManageAcademy, learnerCourseWhere, maybeCertify, progressFor, type CourseProgress, type Session } from "@/lib/academy-server";

export type Requirements = { lessons: boolean; lessonChecks: boolean; courseExams: boolean; finalExam: boolean; managerSignoff: boolean; simulations: boolean };
/** Simulator settings for programs with Onyx AI simulations (Advanced Sales Mastery): pass mark, how many distinct passes, which ones. */
export type SimSettings = { simPass: number; simMin: number; simRequired: string[] };
export const DEFAULT_REQS: Requirements = { lessons: true, lessonChecks: true, courseExams: true, finalExam: true, managerSignoff: true, simulations: false };
export const REQ_LABELS: Record<keyof Requirements, string> = {
  lessons: "Complete every lesson",
  lessonChecks: "Answer every lesson's knowledge check correctly",
  courseExams: "Pass each course's final assessment",
  finalExam: "Pass the comprehensive final assessment",
  managerSignoff: "Manager approval of practical roleplay competency",
  simulations: "Pass the required Onyx AI simulations",
};
export const REQ_KEYS = Object.keys(REQ_LABELS) as (keyof Requirements)[];
export const asReqs = (v: unknown): Requirements => {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(REQ_KEYS.map((k) => [k, typeof o[k] === "boolean" ? o[k] : DEFAULT_REQS[k]])) as Requirements;
};
export const asSim = (v: unknown): SimSettings => {
  const o = (v && typeof v === "object" ? v : {}) as Partial<SimSettings>;
  return { simPass: Number(o.simPass) || 90, simMin: Number(o.simMin) || 10, simRequired: Array.isArray(o.simRequired) ? o.simRequired.map(String) : [] };
};
/** Courses that don't count toward the program certificate (keys). Course 13 starts optional (David 2026-12-06). */
export const optionalCourseKeys = (v: unknown): string[] => {
  const o = (v && typeof v === "object" ? v : {}) as { optionalCourses?: unknown };
  return Array.isArray(o.optionalCourses) ? o.optionalCourses.map(String) : [];
};
/** A course's own practical requirement for its certificate: Onyx simulations completed / passed (Course 13). */
export type CoursePractical = { sims: string[]; complete: number; pass: string[] };
export const simLabel = (st: SimSettings) => `Pass at least ${st.simMin} different Onyx AI simulations (${st.simPass}%+)${st.simRequired.length ? `, including ${st.simRequired.join(", ")}` : ""}`;

/** Course guide (objective, goal, Ryze standard, common mistakes, execution checklist, coaching label). */
export type CourseGuide = { objective?: string; goal?: string; standard?: string; mistakes?: string[]; checklist?: string[]; coachFor?: string; closing?: string; review?: string; simulator?: boolean; practical?: CoursePractical };
export const asGuide = (v: unknown): CourseGuide => (v && typeof v === "object" ? (v as CourseGuide) : {});

export async function programForCategory(categoryId: string) {
  return db.academyProgram.findUnique({ where: { categoryId } });
}

/** Published courses of a program, in order. */
export async function programCourses(categoryId: string, withSimulator = false) {
  const rows = await db.academyCourse.findMany({ where: { categoryId, status: "published" }, orderBy: [{ order: "asc" }, { title: "asc" }],
    select: { id: true, key: true, title: true, emoji: true, summary: true, guide: true, examDraw: true, exam: true, passScore: true } });
  return withSimulator ? rows : rows.filter((c) => !asGuide(c.guide).simulator);
}

export type ProgramStatus = {
  courses: { id: string; title: string; emoji: string; p: CourseProgress; optional: boolean }[];
  lessons: number; done: number; pct: number; coursesDone: number; examsPassed: number; examsTotal: number;
  finalBest: number | null; finalPassed: boolean; signoff: { at: Date; managerId: string; note: string } | null;
  cert: { id: string; issuedAt: Date; finalScore: number | null } | null;
  checks: { key: keyof Requirements; label: string; ok: boolean }[]; eligible: boolean;
  /** Onyx AI simulations (programs that have them): distinct scenarios passed, required ones still missing */
  sims: { total: number; passed: string[]; missing: string[]; settings: SimSettings; ok: boolean } | null;
};

/** The simulation scenarios of a program (grouped under its simulator course). */
export async function programSims(categoryId: string) {
  const sim = (await programCourses(categoryId, true)).find((c) => asGuide(c.guide).simulator);
  // Public fields only: hidden facts, expected execution and outcomes never leave the server for trainee pages.
  return sim ? db.academyScenario.findMany({ where: { courseId: sim.id, kind: "simulation", active: true }, orderBy: { order: "asc" },
    select: { id: true, key: true, title: true, level: true, style: true, investment: true, opening: true, mapCourses: true, focus: true, objective: true, criteria: true, rubric: true, stage: true } }) : [];
}

/** Which simulations each person passed (a manager's correction counts, since it updates `passed`). */
export async function simPasses(userIds: string[], scenarioIds: string[]) {
  const rows = scenarioIds.length && userIds.length ? await db.academyRoleplay.findMany({ where: { userId: { in: userIds }, kind: "sim", scenarioId: { in: scenarioIds }, endedAt: { not: null } },
    select: { userId: true, scenarioId: true, passed: true, score: true, status: true, createdAt: true } }) : [];
  return rows;
}

/** Where one person stands in a program, and whether every required step is met. */
export async function programStatus(userId: string, program: { id: string; categoryId: string; requirements: unknown; finalPass: number }): Promise<ProgramStatus> {
  const reqs = asReqs(program.requirements);
  const courses = await programCourses(program.categoryId);
  const optional = new Set(optionalCourseKeys(program.requirements));
  const optionalIds = new Set(courses.filter((c) => c.key && optional.has(c.key)).map((c) => c.id));
  const prog = await progressFor(userId, courses.map((c) => c.id));
  const [finals, signoff, cert, simList] = await Promise.all([
    db.academyAttempt.findMany({ where: { userId, programId: program.id }, select: { score: true, passed: true } }),
    db.academySignoff.findFirst({ where: { userId, programId: program.id }, orderBy: { createdAt: "desc" } }),
    db.academyProgramCert.findUnique({ where: { userId_programId: { userId, programId: program.id } } }),
    programSims(program.categoryId),
  ]);
  // Simulations that only practice optional courses don't count toward the program certificate.
  const countedSims = simList.filter((x) => { const m = Array.isArray(x.mapCourses) ? (x.mapCourses as string[]) : []; return !m.length || m.some((id) => !optionalIds.has(id)); });
  let sims: ProgramStatus["sims"] = null;
  if (countedSims.length) {
    const settings = asSim(program.requirements);
    const runs = await simPasses([userId], countedSims.map((x) => x.id));
    const keyOf = new Map(countedSims.map((x) => [x.id, x.key ?? x.id]));
    const passed = [...new Set(runs.filter((r) => r.passed).map((r) => keyOf.get(r.scenarioId!)!))];
    const missing = settings.simRequired.filter((k) => !passed.includes(k));
    sims = { total: countedSims.length, passed, missing, settings, ok: passed.length >= Math.min(settings.simMin, countedSims.length) && !missing.length };
  }
  const rows = courses.map((c) => ({ id: c.id, title: c.title, emoji: c.emoji, p: prog.get(c.id)!, optional: optionalIds.has(c.id) }));
  // Only required courses count toward the certificate; optional ones (Course 13 unless made required) show separately.
  const req = rows.filter((r) => !r.optional);
  const lessons = req.reduce((n, r) => n + r.p.lessons, 0), done = req.reduce((n, r) => n + r.p.done, 0);
  const withExam = req.filter((r) => r.p.hasExam);
  const examsPassed = withExam.filter((r) => r.p.examPassed).length;
  const finalBest = finals.length ? Math.max(...finals.map((f) => f.score)) : null;
  const finalPassed = finals.some((f) => f.passed);
  const allLessons = lessons > 0 && done >= lessons;
  const checks = REQ_KEYS.filter((k) => reqs[k] && (k !== "simulations" || sims)).map((k) => ({
    key: k, label: k === "simulations" && sims ? simLabel(sims.settings) : REQ_LABELS[k],
    // Lessons with a check are only "done" once answered right, so the two lesson rules are met together.
    ok: k === "lessons" || k === "lessonChecks" ? allLessons : k === "courseExams" ? examsPassed >= withExam.length : k === "finalExam" ? finalPassed
      : k === "simulations" ? !!sims?.ok : !!signoff,
  }));
  return {
    courses: rows, lessons, done, pct: lessons ? Math.round((done / lessons) * 100) : 0,
    coursesDone: req.filter((r) => r.p.lessons > 0 && r.p.done >= r.p.lessons && (!r.p.hasExam || r.p.examPassed)).length,
    examsPassed, examsTotal: withExam.length, finalBest, finalPassed,
    signoff: signoff ? { at: signoff.createdAt, managerId: signoff.managerId, note: signoff.note } : null,
    cert: cert ? { id: cert.id, issuedAt: cert.issuedAt, finalScore: cert.finalScore } : null,
    checks, eligible: checks.every((c) => c.ok), sims,
  };
}

/** After a simulation is scored: course certificates whose practical requirement it may complete, then the program certificate. */
export async function afterSimScored(userId: string, scenarioId: string | null) {
  const sc = scenarioId ? await db.academyScenario.findUnique({ where: { id: scenarioId }, select: { courseId: true, mapCourses: true } }) : null;
  if (!sc) return;
  for (const cid of Array.isArray(sc.mapCourses) ? (sc.mapCourses as string[]) : []) await maybeCertify(userId, cid);
  const c = sc.courseId ? await db.academyCourse.findUnique({ where: { id: sc.courseId }, select: { categoryId: true } }) : null;
  const p = c ? await db.academyProgram.findUnique({ where: { categoryId: c.categoryId } }) : null;
  if (p) await maybeCertifyProgram(userId, p.id);
}

/** Issue the program certificate once every required step is met (never before). */
export async function maybeCertifyProgram(userId: string, programId: string) {
  const program = await db.academyProgram.findUnique({ where: { id: programId } });
  if (!program) return null;
  const st = await programStatus(userId, program);
  if (st.cert || !st.eligible) return st.cert;
  return db.academyProgramCert.create({ data: { userId, programId, finalScore: st.finalBest } });
}

/** A question drawn from a lesson's knowledge check, ready to show (choices shuffled, answer kept on the server). */
export type DrawnQ = { lessonId: string; q: string; choices: { text: string; i: number }[] };

/** n random lesson-check questions from these courses (first question of each lesson's check). */
async function drawPool(courseIds: string[]) {
  const lessons = await db.academyLesson.findMany({ where: { module: { courseId: { in: courseIds } }, quiz: { not: Prisma.DbNull } }, select: { id: true, quiz: true } });
  return lessons.flatMap((l) => { const q = asQuiz(l.quiz)?.questions[0]; return q ? [{ lessonId: l.id, q }] : []; });
}
/** How many questions a drawn test over these courses has: n, or every lesson check if there are fewer. */
export const drawSize = async (courseIds: string[], n: number) => Math.min(Math.max(1, n), (await drawPool(courseIds)).length);

export async function drawQuestions(courseIds: string[], n: number): Promise<DrawnQ[]> {
  const pool = await drawPool(courseIds);
  for (let k = pool.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [pool[k], pool[j]] = [pool[j], pool[k]]; }
  return pool.slice(0, Math.max(1, n)).map((x) => ({ lessonId: x.lessonId, q: x.q.q, choices: shuffled(x.q.choices) }));
}

/** Grade drawn answers against the lessons' own checks. Returns per-question results and the score. */
export async function gradeDrawn(answers: { lessonId: string; choice: number }[], courseIds: string[]) {
  const lessons = await db.academyLesson.findMany({ where: { id: { in: answers.map((a) => a.lessonId) }, module: { courseId: { in: courseIds } } }, select: { id: true, quiz: true } });
  const byId = new Map(lessons.map((l) => [l.id, asQuiz(l.quiz)?.questions[0] as QuizQuestion | undefined]));
  const results = answers.map((a) => { const q = byId.get(a.lessonId); return { lessonId: a.lessonId, correct: !!q && q.answer === a.choice, answer: q?.answer ?? -1, explain: q?.explain }; });
  const right = results.filter((r) => r.correct).length;
  return { results, right, total: results.length, score: results.length ? Math.round((right / results.length) * 100) : 0, valid: lessons.length === answers.length };
}

/** Culture shown on a program's page (David 2026-12-06). */
export const PROGRAM_CULTURE: Record<string, { values: string[]; tagline: string; certificate: string; situational?: boolean }> = {
  sales10: {
    values: ["Strive To Be The Best", "Bring Energy & Intention Everyday", "No Excuses, Show Up", "Have An Open Mind", "Team Over Self"],
    tagline: "More Than a Backyard — It's a Lifestyle.",
    certificate: "Ryze 10-Step Sales Process Certification",
  },
  asm: {
    values: ["Strive To Be The Best", "Bring Energy & Intention Everyday", "No Excuses, Show Up", "Have An Open Mind", "Team Over Self"],
    tagline: "More Than a Backyard — It's a Lifestyle.",
    certificate: "Ryze Elite Closer Certification",
  },
  /** Company Culture & Onboarding (David 2026-12-07): no sales tools; Onyx situations instead of homeowners. */
  culture: {
    values: ["Strive To Be The Best", "Bring Energy & Intention Everyday", "No Excuses, Show Up", "Have An Open Mind", "Team Over Self"],
    tagline: "More Than a Backyard — It's a Lifestyle.",
    certificate: "Ryze Culture Certified",
    situational: true,
  },
};
export const certificateName = (p: { key: string; title: string }) => PROGRAM_CULTURE[p.key]?.certificate ?? `${p.title} Certification`;

/** A program the signed-in person can open (its category is live and they can see its courses), or null. */
export async function programFor(s: Session, key: string) {
  const p = await db.academyProgram.findUnique({ where: { key } });
  if (!p) return null;
  if (canManageAcademy(s.user.role.key)) return p;
  const cat = await db.academyCategory.findUnique({ where: { id: p.categoryId }, select: { archived: true } });
  const visible = await db.academyCourse.count({ where: { categoryId: p.categoryId, ...learnerCourseWhere(s) } });
  return cat && !cat.archived && visible > 0 ? p : null;
}

/** A Quick Reference resource by its short name (e.g. "discount-calculator") or id. */
export async function referenceFor(program: { id: string; key: string }, ref: string) {
  return db.academyReference.findFirst({ where: { programId: program.id, OR: [{ key: `${program.key}-${ref}` }, { id: ref }] } });
}
export const refSlug = (program: { key: string }, r: { id: string; key: string | null }) => (r.key?.startsWith(`${program.key}-`) ? r.key.slice(program.key.length + 1) : r.id);

export type StepStat = { courseId: string; title: string; lessons: number; done: number; answered: number; firstTry: number; firstTryPct: number | null; wrongTries: number; examFails: number; examPassed: boolean; practiced: number; scenarios: number; weak: boolean };
export type ProgramRow = {
  userId: string; lessons: number; done: number; pct: number; firstTryPct: number | null; failed: number; practiced: number; scenarios: number;
  finalBest: number | null; finalPassed: boolean; signoff: Date | null; cert: Date | null; lastActive: Date | null; steps: StepStat[]; weak: StepStat[]; started: boolean;
  /** Onyx AI simulations: distinct passed, total available, completed attempts, average score of completed attempts */
  sim: { passed: number; total: number; attempts: number; avg: number | null } | null;
};

/**
 * Program numbers for many people at once (team dashboard + person page): progress, first-attempt accuracy, failed
 * attempts, roleplays practiced, final, sign-off, certification, and which steps need coaching. A step is flagged when
 * first-try accuracy on its knowledge checks is under 80% (3+ answered) or its assessment was failed twice or more.
 * Progress cleared by a reset doesn't count; quiz history always does.
 */
export async function programTeamReport(program: { id: string; categoryId: string }, userIds: string[]): Promise<Map<string, ProgramRow>> {
  const out = new Map<string, ProgramRow>();
  if (!userIds.length) return out;
  const courses = await programCourses(program.categoryId);
  const ids = courses.map((c) => c.id);
  const [lessons, scen] = await Promise.all([
    db.academyLesson.findMany({ where: { module: { courseId: { in: ids } } }, select: { id: true, module: { select: { courseId: true } } } }),
    db.academyScenario.findMany({ where: { courseId: { in: ids }, active: true }, select: { id: true, courseId: true } }),
  ]);
  const courseOf = new Map(lessons.map((l) => [l.id, l.module.courseId]));
  const scenCourse = new Map(scen.map((x) => [x.id, x.courseId!]));
  const simList = await programSims(program.categoryId);
  const simRuns = await simPasses(userIds, simList.map((x) => x.id));
  const [progress, lessonTries, examTries, finals, practice, signoffs, certs, resets] = await Promise.all([
    db.academyProgress.findMany({ where: { userId: { in: userIds }, lessonId: { in: [...courseOf.keys()] } }, select: { userId: true, lessonId: true, completedAt: true } }),
    db.academyAttempt.findMany({ where: { userId: { in: userIds }, lessonId: { in: [...courseOf.keys()] } }, orderBy: { createdAt: "asc" }, select: { userId: true, lessonId: true, passed: true, createdAt: true } }),
    db.academyAttempt.findMany({ where: { userId: { in: userIds }, courseId: { in: ids } }, select: { userId: true, courseId: true, passed: true, createdAt: true } }),
    db.academyAttempt.findMany({ where: { userId: { in: userIds }, programId: program.id }, select: { userId: true, score: true, passed: true, createdAt: true } }),
    db.academyPractice.findMany({ where: { userId: { in: userIds }, scenarioId: { in: [...scenCourse.keys()] } }, select: { userId: true, scenarioId: true } }),
    db.academySignoff.findMany({ where: { userId: { in: userIds }, programId: program.id }, orderBy: { createdAt: "desc" }, select: { userId: true, createdAt: true } }),
    db.academyProgramCert.findMany({ where: { userId: { in: userIds }, programId: program.id }, select: { userId: true, issuedAt: true } }),
    db.academyReset.findMany({ where: { userId: { in: userIds }, courseId: { in: ids } }, select: { userId: true, courseId: true, createdAt: true } }),
  ]);
  for (const userId of userIds) {
    const steps: StepStat[] = courses.map((c) => ({ courseId: c.id, title: c.title, lessons: 0, done: 0, answered: 0, firstTry: 0, firstTryPct: null, wrongTries: 0, examFails: 0, examPassed: false, practiced: 0, scenarios: 0, weak: false }));
    const by = new Map(steps.map((x) => [x.courseId, x]));
    for (const l of lessons) by.get(l.module.courseId)!.lessons++;
    for (const p of progress) if (p.userId === userId) by.get(courseOf.get(p.lessonId)!)!.done++;
    const seen = new Set<string>();
    for (const a of lessonTries) {
      if (a.userId !== userId) continue;
      const st = by.get(courseOf.get(a.lessonId!)!)!;
      if (!seen.has(a.lessonId!)) { seen.add(a.lessonId!); st.answered++; if (a.passed) st.firstTry++; }
      if (!a.passed) st.wrongTries++;
    }
    for (const e of examTries) {
      if (e.userId !== userId) continue;
      const st = by.get(e.courseId!)!;
      if (!e.passed) st.examFails++;
      else if (!resets.some((r) => r.userId === userId && r.courseId === e.courseId && r.createdAt > e.createdAt)) st.examPassed = true;
    }
    for (const x of scen) by.get(x.courseId!)!.scenarios++;
    const practicedIds = new Set(practice.filter((p) => p.userId === userId).map((p) => p.scenarioId));
    for (const id of practicedIds) by.get(scenCourse.get(id)!)!.practiced++;
    for (const st of steps) {
      st.firstTryPct = st.answered ? Math.round((st.firstTry / st.answered) * 100) : null;
      st.weak = (st.answered >= 3 && (st.firstTryPct ?? 100) < 80) || st.examFails >= 2;
    }
    const mine = finals.filter((f) => f.userId === userId);
    const lessonsN = steps.reduce((n, x) => n + x.lessons, 0), doneN = steps.reduce((n, x) => n + x.done, 0);
    const answered = steps.reduce((n, x) => n + x.answered, 0), first = steps.reduce((n, x) => n + x.firstTry, 0);
    const times = [...progress.filter((p) => p.userId === userId).map((p) => p.completedAt), ...lessonTries.filter((a) => a.userId === userId).map((a) => a.createdAt), ...mine.map((f) => f.createdAt)];
    out.set(userId, {
      userId, lessons: lessonsN, done: doneN, pct: lessonsN ? Math.round((doneN / lessonsN) * 100) : 0,
      firstTryPct: answered ? Math.round((first / answered) * 100) : null,
      failed: steps.reduce((n, x) => n + x.wrongTries + x.examFails, 0) + mine.filter((f) => !f.passed).length,
      practiced: practicedIds.size, scenarios: scen.length,
      finalBest: mine.length ? Math.max(...mine.map((f) => f.score)) : null, finalPassed: mine.some((f) => f.passed),
      signoff: signoffs.find((x) => x.userId === userId)?.createdAt ?? null, cert: certs.find((x) => x.userId === userId)?.issuedAt ?? null,
      lastActive: times.length ? new Date(Math.max(...times.map((t) => t.getTime()))) : null,
      steps, weak: steps.filter((x) => x.weak), started: times.length > 0 || simRuns.some((r) => r.userId === userId),
      sim: simList.length ? (() => {
        const mineRuns = simRuns.filter((r) => r.userId === userId && r.status === "completed");
        return { passed: new Set(mineRuns.filter((r) => r.passed).map((r) => r.scenarioId)).size, total: simList.length, attempts: mineRuns.length,
          avg: mineRuns.length ? Math.round(mineRuns.reduce((n, r) => n + (r.score ?? 0), 0) / mineRuns.length) : null };
      })() : null,
    });
  }
  return out;
}
