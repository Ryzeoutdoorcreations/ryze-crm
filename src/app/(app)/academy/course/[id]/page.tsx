import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { ensureAcademy } from "@/lib/academy-seed";
import { asQuiz, assignmentsFor, canManageAcademy, checkStatsFor, completedOn, courseOutline, learnerCourseWhere, maybeCertify, practicalStatus, progressFor } from "@/lib/academy-server";
import { LEARN_STATES, learnState } from "@/lib/academy";
import { Bar, DueChip, PendingBadge, azDate } from "@/components/academy/ui";
import { GuideDetails, GuideIntro } from "@/components/academy/program";
import { asGuide } from "@/lib/academy-program";

/** A course: progress, modules and lessons in order, final exam and certificate. */
export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  await ensureAcademy();
  const { id } = await params;
  const manage = canManageAcademy(s.user.role.key);
  const course = await db.academyCourse.findFirst({ where: { id, ...(manage ? {} : learnerCourseWhere(s)) }, include: { category: true } });
  if (!course) notFound();
  const [outline, prog, done, assigned, cert, best, checks] = await Promise.all([
    courseOutline(id), progressFor(s.user.id, [id]),
    db.academyProgress.findMany({ where: { userId: s.user.id, lesson: { module: { courseId: id } } }, select: { lessonId: true } }),
    assignmentsFor(s.user), db.academyCertificate.findUnique({ where: { userId_courseId: { userId: s.user.id, courseId: id } } }),
    db.academyAttempt.findFirst({ where: { userId: s.user.id, courseId: id }, orderBy: { score: "desc" }, select: { score: true, passed: true } }),
    checkStatsFor(s.user.id, [id]).then((m) => m.get(id)!),
  ]);
  const guide = asGuide(course.guide);
  const prog0 = await db.academyProgram.findUnique({ where: { categoryId: course.categoryId }, select: { key: true } });
  if (guide.simulator && prog0) redirect(`/academy/p/${prog0.key}/simulator`);
  const simRows = await db.academyScenario.findMany({ where: { kind: "simulation", active: true, mapCourses: { array_contains: [id] } }, orderBy: { order: "asc" }, select: { id: true, key: true, title: true, opening: true } });
  const simPassed = new Set(simRows.length ? (await db.academyRoleplay.findMany({ where: { userId: s.user.id, kind: "sim", passed: true, scenarioId: { in: simRows.map((x) => x.id) } }, select: { scenarioId: true } })).map((x) => x.scenarioId) : []);
  const sims = simRows.map((x) => ({ id: x.id, key: x.key ?? "", title: x.title, opening: x.opening, passed: simPassed.has(x.id) }));
  const scenarios = await db.academyScenario.findMany({ where: { courseId: id, active: true }, orderBy: [{ order: "asc" }, { createdAt: "asc" }], select: { id: true, title: true, expected: true } });
  const practiced = new Set(scenarios.length ? (await db.academyPractice.findMany({ where: { userId: s.user.id, scenarioId: { in: scenarios.map((x) => x.id) } }, select: { scenarioId: true } })).map((x) => x.scenarioId) : []);
  const practical = await practicalStatus(s.user.id, course.guide);
  // A certificate that was waiting on the practical requirement is issued as soon as it's met.
  const certNow = cert ?? (practical?.ok ? await maybeCertify(s.user.id, id) : null);
  const p = prog.get(id)!;
  const state = learnState(p);
  const finished = await completedOn(s.user.id, id, p);
  const doneSet = new Set(done.map((d) => d.lessonId));
  const all = outline.flatMap((m) => m.lessons);
  const next = all.find((l) => !doneSet.has(l.id));
  const mine = assigned.find((a) => a.courseId === id);
  const exam = asQuiz(course.exam);
  const examCount = course.examDraw > 0 ? Math.min(course.examDraw, all.filter((l) => asQuiz(l.quiz)).length) : exam?.questions.length ?? 0;
  const lessonsDone = p.lessons > 0 && p.done >= p.lessons;
  let n = 0;
  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-6">
      <Link href={`/academy/c/${course.category.slug}`} className="text-sm text-violet-700">‹ {course.category.emoji} {course.category.name}</Link>
      <header className="overflow-hidden rounded-3xl text-white" style={{ background: `linear-gradient(135deg, ${course.category.color}, #0f172a)` }}>
        <div className="p-5 sm:p-7">
          <div className="flex items-start justify-between gap-3">
            <span className="text-5xl" aria-hidden>{course.emoji}</span>
            <div className="flex flex-wrap justify-end gap-1.5">
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${LEARN_STATES[state].tone}`}>{LEARN_STATES[state].label}</span>
              {course.status !== "published" && <span className="rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold capitalize text-slate-800">{course.status}</span>}
              {mine && <DueChip dueAt={mine.dueAt} done={!!cert} />}
            </div>
          </div>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{course.title}</h1>
          {course.summary && <p className="mt-1 text-white/80">{course.summary}</p>}
          <p className="mt-2 text-sm text-white/70">{outline.length} module{outline.length === 1 ? "" : "s"} · {all.length} lessons · about {all.reduce((m, l) => m + l.minutes, 0)} min{examCount ? ` · final ${course.examDraw > 0 ? "assessment" : "quiz"}` : ""}{course.certificate ? " · certificate" : ""}</p>
        </div>
        <div className="bg-black/20 px-5 py-3 sm:px-7">
          <div className="mb-1 flex justify-between text-sm"><span>{p.pct}% complete</span><span>{p.done}/{p.lessons} lessons</span></div>
          <Bar pct={p.pct} tone="bg-emerald-400" />
        </div>
      </header>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Completed", `${p.done} lesson${p.done === 1 ? "" : "s"}`],
          ["Remaining", `${Math.max(0, p.lessons - p.done)} lesson${p.lessons - p.done === 1 ? "" : "s"}`],
          ["Knowledge checks", checks.firstTryPct != null ? `${checks.firstTryPct}% right first try` : "None answered yet"],
          ["Completion date", finished ? azDate(finished) : "Not yet"],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-slate-200 bg-white px-3 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{k}</p>
            <p className="text-sm font-semibold text-slate-900">{v}</p>
          </div>
        ))}
      </div>

      {certNow ? (
        <Link href={`/academy/certificate/${certNow.id}`} className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
          <span className="text-3xl" aria-hidden>🏅</span><span><b>Certified</b> {azDate(certNow.issuedAt)}{certNow.score != null ? ` · ${certNow.score}%` : ""}. View certificate ›</span>
        </Link>
      ) : next ? (
        <Link href={`/academy/lesson/${next.id}`} className="block rounded-2xl bg-violet-700 py-3.5 text-center text-lg font-semibold text-white">{p.done ? "Continue" : "Start"}: {next.title} ›</Link>
      ) : null}

      <GuideIntro guide={guide} />

      {manage && <Link href={`/academy/manage/course/${id}`} className="block rounded-xl border border-slate-300 bg-white py-2.5 text-center text-sm font-semibold text-slate-800">✏️ Edit this course</Link>}

      {outline.map((m, mi) => (
        <section key={m.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Module {mi + 1}</p>
            <h2 className="font-semibold text-slate-900">{m.title}</h2>
            {m.summary && <p className="text-sm text-slate-500">{m.summary}</p>}
          </div>
          <ol className="divide-y divide-slate-100">
            {m.lessons.map((l) => {
              const ok = doneSet.has(l.id); n++;
              return (
                <li key={l.id}>
                  <Link href={`/academy/lesson/${l.id}`} className="flex items-center gap-3 px-4 py-3.5 active:bg-slate-50">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold ${ok ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{ok ? "✓" : n}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-slate-900"><span aria-hidden>{l.emoji}</span> {l.title}</span>
                      <span className="flex flex-wrap items-center gap-1.5 text-sm text-slate-500">
                        {l.approval !== "approved" && <PendingBadge />}{asQuiz(l.quiz) && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800">{asQuiz(l.quiz)!.questions.length === 1 ? "Check" : "Quiz"}</span>}
                        <span className="truncate">{l.summary}</span>
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-slate-400">{l.minutes} min ›</span>
                  </Link>
                </li>
              );
            })}
            {!m.lessons.length && <li className="px-4 py-3 text-sm text-slate-500">No lessons yet.</li>}
          </ol>
        </section>
      ))}

      <GuideDetails guide={guide} scenarios={scenarios} practiced={practiced} sims={sims} simBase={prog0 ? `/academy/p/${prog0.key}/simulator` : undefined} />

      {examCount > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">📝 Final {course.examDraw > 0 ? "assessment" : "quiz"}</h2>
          <p className="mt-1 text-sm text-slate-600">{examCount} questions{course.examDraw > 0 ? " drawn from this course's lessons" : ""} · pass with {course.passScore}%{best ? ` · your best: ${best.score}%${best.passed ? " ✓" : ""}` : ""}</p>
          {lessonsDone || p.examPassed ? (
            <Link href={`/academy/course/${id}/exam`} className="mt-3 block rounded-xl bg-violet-700 py-3 text-center font-semibold text-white">{best ? "Take it again" : `Take the final ${course.examDraw > 0 ? "assessment" : "quiz"}`}</Link>
          ) : <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-500">Finish every lesson to unlock it.</p>}
        </section>
      )}
      {practical && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">🤖 Practical requirement for the course certificate</h2>
          <p className="mt-1 text-sm text-slate-600">Complete {practical.need} of the {practical.total} Onyx simulations for this course{(asGuide(course.guide).practical?.pass ?? []).length ? ` and pass ${(asGuide(course.guide).practical?.pass ?? []).join(", ")}` : ""}.</p>
          <p className="mt-2 text-sm font-semibold text-slate-800">{practical.completed.length} of {practical.need} completed{practical.missingPass.length ? ` · still to pass: ${practical.missingPass.join(", ")}` : practical.ok ? " · ✓ met" : ""}</p>
        </section>
      )}
    </div>
  );
}
