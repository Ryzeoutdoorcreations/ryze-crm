import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { cleanResources } from "@/lib/academy";
import { asQuiz, asSteps, canManageAcademy } from "@/lib/academy-server";
import { LessonEditor } from "@/components/academy/lesson-editor";
import { deleteLessonAction } from "../../../actions";

/** Owner/Admin: edit one lesson. */
export default async function EditLesson({ params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canManageAcademy(s.user.role.key)) redirect("/academy");
  const { id } = await params;
  const l = await db.academyLesson.findUnique({ where: { id }, include: { module: { select: { courseId: true, course: { select: { title: true } } } } } });
  if (!l) notFound();
  const modules = await db.academyModule.findMany({ where: { courseId: l.module.courseId }, orderBy: { order: "asc" }, select: { id: true, title: true } });
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/academy/manage/course/${l.module.courseId}`} className="text-sm text-violet-700">‹ {l.module.course.title}</Link>
      <h1 className="text-2xl font-bold text-slate-900">Edit lesson</h1>
      <LessonEditor courseId={l.module.courseId} modules={modules}
        initial={{ id: l.id, title: l.title, emoji: l.emoji, summary: l.summary, minutes: l.minutes, moduleId: l.moduleId, approval: l.approval, steps: asSteps(l.steps), resources: cleanResources(l.resources), quiz: asQuiz(l.quiz) }} />
      <details className="mb-28 rounded-2xl border border-rose-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-semibold text-rose-700">Delete this lesson</summary>
        <form action={deleteLessonAction} className="mt-2"><input type="hidden" name="id" value={l.id} /><button className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white">Delete lesson and its progress</button></form>
      </details>
    </div>
  );
}
