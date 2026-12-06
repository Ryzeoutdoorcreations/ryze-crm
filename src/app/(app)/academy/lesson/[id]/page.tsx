import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { cleanResources, shuffled } from "@/lib/academy";
import { ensureAcademy } from "@/lib/academy-seed";
import { asQuiz, asSteps, canManageAcademy, courseOutline, learnerCourseWhere } from "@/lib/academy-server";
import { MediaList, Rich } from "@/components/academy/rich";
import { QuizRunner } from "@/components/academy/quiz";
import { azDate } from "@/components/academy/ui";
import { approveLessonAction, completeLessonAction } from "../../actions";

/** One Academy lesson: steps with pictures and videos, downloads, the quiz, and Done / Next. */
export default async function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  await ensureAcademy();
  const { id } = await params;
  const manage = canManageAcademy(s.user.role.key);
  const l = await db.academyLesson.findFirst({ where: { id, ...(manage ? {} : { module: { course: learnerCourseWhere(s) } }) },
    include: { module: { select: { title: true, course: { select: { id: true, title: true, passScore: true, category: { select: { color: true } } } } } } } });
  if (!l) notFound();
  const course = l.module.course;
  const [outline, done] = await Promise.all([
    courseOutline(course.id),
    db.academyProgress.findUnique({ where: { userId_lessonId: { userId: s.user.id, lessonId: id } } }),
  ]);
  const all = outline.flatMap((m) => m.lessons);
  const i = all.findIndex((x) => x.id === id);
  const prev = all[i - 1] ?? null, next = all[i + 1] ?? null;
  const steps = asSteps(l.steps);
  const quiz = asQuiz(l.quiz);
  const resources = cleanResources(l.resources);
  const pending = l.approval !== "approved";

  return (
    <article className="mx-auto max-w-3xl space-y-4 pb-6">
      <header>
        <Link href={`/academy/course/${course.id}`} className="text-sm text-violet-700">‹ {course.title} · lesson {i + 1} of {all.length}</Link>
        <h1 className="mt-1 text-2xl font-bold text-slate-900"><span aria-hidden>{l.emoji}</span> {l.title}</h1>
        {l.summary && <p className="text-slate-600">{l.summary}</p>}
        <p className="mt-1 text-sm text-slate-500">{l.module.title} · about {l.minutes} min{done ? " · ✓ done" : ""}</p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${((i + 1) / Math.max(1, all.length)) * 100}%`, background: course.category.color }} /></div>
      </header>

      {pending && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <b>Pending approval.</b> This lesson hasn&apos;t been approved by the office yet, so some details may change. Amber boxes mark what still needs to be filled in.
          {manage && (
            <form action={approveLessonAction} className="mt-3 flex flex-wrap gap-2">
              <input type="hidden" name="id" value={l.id} /><input type="hidden" name="approve" value="1" />
              <button className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white">✓ Approve lesson</button>
              <Link href={`/academy/manage/lesson/${l.id}`} className="rounded-xl border border-amber-400 bg-white px-4 py-2 font-semibold text-amber-900">✏️ Edit</Link>
            </form>
          )}
        </div>
      )}
      {!pending && manage && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">
          <span>✓ Approved{l.approvedAt ? ` ${azDate(l.approvedAt)}` : ""}</span>
          <Link href={`/academy/manage/lesson/${l.id}`} className="font-semibold text-violet-700">✏️ Edit lesson</Link>
        </div>
      )}

      <ol className="space-y-3">
        {steps.map((st, k) => (
          <li key={k} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            {st.title && (
              <h2 className="mb-2 flex items-center gap-2.5 text-lg font-semibold text-slate-900">
                {steps.length > 1 && steps.every((x) => x.title) && <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-violet-100 text-sm font-bold text-violet-800">{k + 1}</span>}{st.title}
              </h2>
            )}
            {st.body && <Rich text={st.body} />}
            {st.media && <MediaList media={st.media} />}
          </li>
        ))}
      </ol>

      {resources.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">📎 Downloads</h2>
          <ul className="mt-2 space-y-2">
            {resources.map((r, k) => (
              <li key={k}><a href={r.mediaId ? `/api/academy/media/${r.mediaId}` : r.url} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-3 text-sm font-medium text-slate-800">
                <span className="truncate">{r.name}</span><span className="shrink-0 text-violet-700">{r.mediaId ? "Download" : "Open"} ›</span>
              </a></li>
            ))}
          </ul>
        </section>
      )}

      {quiz ? (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900">{quiz.questions.length === 1 ? "✅ Knowledge check" : "📝 Quiz"} {done && <span className="ml-1 text-sm font-normal text-emerald-700">✓ passed</span>}</h2>
          {!done && <p className="-mt-2 text-sm text-slate-500">Answer correctly to complete this lesson.</p>}
          <QuizRunner target={{ lessonId: l.id }} questions={quiz.questions.map((x) => ({ q: x.q, choices: shuffled(x.choices) }))} pass={100} passedBefore={!!done}
            next={next ? { href: `/academy/lesson/${next.id}`, label: `Next: ${next.title}` } : null} courseHref={`/academy/course/${course.id}`} />
        </section>
      ) : (
        <form action={completeLessonAction} className="rounded-2xl border border-slate-200 bg-white p-3">
          <input type="hidden" name="lesson" value={l.id} />
          {done ? <>
            <input type="hidden" name="undo" value="1" />
            <div className="flex gap-2">
              <button className="flex-1 rounded-xl bg-emerald-50 py-3 text-sm font-semibold text-emerald-800">✓ Done · undo</button>
              {next && <Link href={`/academy/lesson/${next.id}`} className="flex-1 rounded-xl bg-violet-700 py-3 text-center text-sm font-semibold text-white">Next lesson ›</Link>}
            </div>
          </> : <>
            {next && <input type="hidden" name="next" value={next.id} />}
            <button className="w-full rounded-xl bg-violet-700 py-3.5 font-semibold text-white">{next ? "Done · next lesson ›" : "Mark as done"}</button>
          </>}
        </form>
      )}

      <nav className="flex justify-between gap-2 text-sm">
        {prev ? <Link href={`/academy/lesson/${prev.id}`} className="truncate text-violet-700">‹ {prev.title}</Link> : <span />}
        {!next && <Link href={`/academy/course/${course.id}`} className="text-violet-700">Back to the course ›</Link>}
      </nav>
    </article>
  );
}
