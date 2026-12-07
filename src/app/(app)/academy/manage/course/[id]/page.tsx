import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { AUDIENCES, STATUSES } from "@/lib/academy";
import { asQuiz, canManageAcademy, courseOutline } from "@/lib/academy-server";
import { Move } from "@/components/academy/move";
import { QuizEditor } from "@/components/academy/quiz-editor";
import { PendingBadge, azDate } from "@/components/academy/ui";
import { addAssignmentAction, addLessonAction, addModuleAction, deleteCourseAction, deleteModuleAction, removeAssignmentAction, saveCourseAction, saveExamAction, saveModuleAction, setCourseStatusAction } from "../../../actions";

const input = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5";

/** Owner/Admin: one course's settings, modules and lessons, final quiz and assignments. */
export default async function ManageCourse({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canManageAcademy(s.user.role.key)) redirect("/academy");
  const { id } = await params;
  const sp = await searchParams;
  const course = await db.academyCourse.findUnique({ where: { id }, include: { assignments: { orderBy: { createdAt: "asc" } } } });
  if (!course) notFound();
  const [outline, cats, roles, users] = await Promise.all([
    courseOutline(id),
    db.academyCategory.findMany({ orderBy: { order: "asc" }, select: { id: true, name: true, emoji: true } }),
    db.role.findMany({ orderBy: { name: "asc" }, select: { key: true, name: true } }),
    db.user.findMany({ where: { active: true, deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, role: { select: { name: true } } } }),
  ]);
  const roleName = (k: string) => roles.find((r) => r.key === k)?.name ?? k;
  const userName = (u: string) => users.find((x) => x.id === u)?.name ?? "Former user";
  const ret = `/academy/manage/course/${id}`;
  const exam = asQuiz(course.exam);
  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-6">
      <div className="flex items-center justify-between gap-2">
        <Link href="/academy/manage" className="text-sm text-violet-700">‹ Manage courses</Link>
        <Link href={`/academy/course/${id}`} className="text-sm font-semibold text-violet-700">Preview as learner ›</Link>
      </div>
      <h1 className="text-2xl font-bold text-slate-900">{course.emoji} {course.title}</h1>
      {sp.ok && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{sp.ok}</p>}
      {sp.err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{sp.err}</p>}

      <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3">
        <span className="text-sm text-slate-600">Status:</span>
        {STATUSES.map((st) => (
          <form key={st.key} action={setCourseStatusAction}>
            <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={st.key} />
            <button className={`rounded-full px-3.5 py-2 text-sm font-semibold ${course.status === st.key ? `${st.tone} ring-2 ring-slate-900/20` : "border border-slate-200 text-slate-600"}`}>
              {st.key === "published" && course.status !== "published" ? "Publish" : st.key === "archived" && course.status !== "archived" ? "Archive" : st.key === "draft" && course.status !== "draft" ? "Back to draft" : st.label}
            </button>
          </form>
        ))}
      </section>

      <details className="rounded-2xl border border-slate-200 bg-white p-4" open={course.title === "New course"}>
        <summary className="cursor-pointer font-semibold text-slate-900">Course details</summary>
        <form action={saveCourseAction} className="mt-3 grid grid-cols-[4rem_1fr] gap-2 text-sm">
          <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={course.status} />
          <input name="emoji" defaultValue={course.emoji} aria-label="Emoji" className={`${input} text-center`} />
          <input name="title" defaultValue={course.title} required className={input} />
          <textarea name="summary" defaultValue={course.summary} rows={2} placeholder="What this course covers" className={`${input} col-span-2`} />
          <label className="col-span-2">Category
            <select name="categoryId" defaultValue={course.categoryId} className={input}>{cats.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}</select></label>
          <label className="col-span-2">Who can see it
            <select name="audience" defaultValue={course.audience} className={input}>{AUDIENCES.map((a) => <option key={a.key} value={a.key}>{a.label}: {a.help}</option>)}</select></label>
          <label>Pass %<input name="passScore" type="number" min={0} max={100} defaultValue={course.passScore} className={input} /></label>
          <label className="col-span-2">Final assessment drawn from the lesson checks: how many questions (0 = use the written final quiz below)
            <input name="examDraw" type="number" min={0} max={100} defaultValue={course.examDraw} className={input} /></label>
          <label className="flex items-end gap-2 pb-2.5"><input type="checkbox" name="certificate" defaultChecked={course.certificate} className="h-5 w-5" /> Give a certificate when finished</label>
          <button className="col-span-2 rounded-xl bg-slate-900 py-2.5 font-semibold text-white">Save details</button>
        </form>
      </details>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Modules and lessons</h2>
        {outline.map((m, mi) => (
          <div key={m.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2.5">
              <details className="min-w-0 flex-1">
                <summary className="cursor-pointer font-semibold text-slate-900">Module {mi + 1}: {m.title}</summary>
                <form action={saveModuleAction} className="mt-2 space-y-2 text-sm">
                  <input type="hidden" name="id" value={m.id} />
                  <input name="title" defaultValue={m.title} className={input} />
                  <input name="summary" defaultValue={m.summary} placeholder="Short description (optional)" className={input} />
                  <div className="flex gap-2"><button className="flex-1 rounded-xl bg-slate-900 py-2 font-semibold text-white">Save</button></div>
                </form>
                <form action={deleteModuleAction} className="mt-2"><input type="hidden" name="id" value={m.id} /><button className="text-sm text-rose-700">Delete module (must be empty)</button></form>
              </details>
              <Move kind="module" id={m.id} ret={ret} first={mi === 0} last={mi === outline.length - 1} />
            </div>
            <ul className="divide-y divide-slate-100">
              {m.lessons.map((l, li) => (
                <li key={l.id} className="flex items-center gap-2 px-3 py-2">
                  <Link href={`/academy/manage/lesson/${l.id}`} className="flex min-w-0 flex-1 items-center gap-2">
                    <span aria-hidden>{l.emoji}</span>
                    <span className="min-w-0"><span className="block truncate text-sm font-medium text-slate-900">{l.title}</span>
                      <span className="flex gap-1.5">{l.approval === "pending" ? <PendingBadge /> : l.approval === "retired" ? <span className="text-[11px] font-semibold text-slate-500">Retired</span> : <span className="text-[11px] font-semibold text-emerald-700">✓ Approved</span>}{asQuiz(l.quiz) && <span className="text-[11px] font-semibold text-violet-700">Quiz</span>}</span></span>
                  </Link>
                  <Move kind="lesson" id={l.id} ret={ret} first={li === 0} last={li === m.lessons.length - 1} />
                </li>
              ))}
            </ul>
            <form action={addLessonAction} className="flex gap-2 border-t border-slate-100 p-2.5">
              <input type="hidden" name="moduleId" value={m.id} />
              <input name="title" placeholder="New lesson title" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              <button className="shrink-0 rounded-xl bg-violet-700 px-3 py-2 text-sm font-semibold text-white">+ Lesson</button>
            </form>
          </div>
        ))}
        <form action={addModuleAction} className="flex gap-2">
          <input type="hidden" name="courseId" value={id} />
          <input name="title" placeholder="New module title" className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm" />
          <button className="shrink-0 rounded-xl border border-violet-300 bg-white px-3 py-2.5 text-sm font-semibold text-violet-800">+ Module</button>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <details>
          <summary className="cursor-pointer font-semibold text-slate-900">📝 Final quiz <span className="font-normal text-slate-500">· {exam ? `${exam.questions.length} questions` : "none"}</span></summary>
          <p className="mt-1 text-sm text-slate-500">Optional. Unlocks after every lesson; passing it gives the certificate.</p>
          <QuizEditor initial={exam} save={saveExamAction.bind(null, id)} />
        </details>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">👥 Assigned to</h2>
        <p className="text-sm text-slate-500">A role assignment covers everyone with that role, now and later. Only published courses show up for learners.</p>
        <ul className="mt-2 divide-y divide-slate-100">
          {course.assignments.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span>{a.roleKey ? <>Role: <b>{roleName(a.roleKey)}</b></> : <>Person: <b>{userName(a.userId ?? "")}</b></>}
                <span className="text-slate-500"> · {a.dueAt ? `due ${azDate(a.dueAt)}` : a.dueDays ? `due ${a.dueDays} days after they start` : "no due date"}</span></span>
              <form action={removeAssignmentAction}><input type="hidden" name="id" value={a.id} /><button className="text-rose-700">Remove</button></form>
            </li>
          ))}
          {!course.assignments.length && <li className="py-2 text-sm text-slate-500">Not assigned yet.</li>}
        </ul>
        <form action={addAssignmentAction} className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <input type="hidden" name="courseId" value={id} />
          <select name="who" required className={`${input} col-span-2`} defaultValue="">
            <option value="" disabled>Pick a role or a person…</option>
            <optgroup label="Roles">{roles.map((r) => <option key={r.key} value={`role:${r.key}`}>{r.name}</option>)}</optgroup>
            <optgroup label="People">{users.map((u) => <option key={u.id} value={`user:${u.id}`}>{u.name} ({u.role.name})</option>)}</optgroup>
          </select>
          <label>Due in (days)<input name="dueDays" type="number" min={1} placeholder="14" className={input} /></label>
          <label>or by date<input name="dueAt" type="date" className={input} /></label>
          <button className="col-span-2 rounded-xl bg-violet-700 py-2.5 font-semibold text-white">Assign</button>
        </form>
      </section>

      <details className="rounded-2xl border border-rose-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-semibold text-rose-700">Delete this course</summary>
        <p className="mt-2 text-sm text-slate-600">Removes its modules, lessons, progress and certificates. Archive it instead to keep the history.</p>
        <form action={deleteCourseAction} className="mt-2 flex gap-2">
          <input type="hidden" name="id" value={id} />
          <input name="confirm" placeholder="Type DELETE" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <button className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white">Delete</button>
        </form>
      </details>
    </div>
  );
}
