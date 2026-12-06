import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { asQuiz, learnerCourseWhere, progressFor } from "@/lib/academy-server";
import { QuizRunner } from "@/components/academy/quiz";
import { shuffled } from "@/lib/academy";

/** A course's final quiz. Unlocks when every lesson is done. */
export default async function ExamPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const { id } = await params;
  const c = await db.academyCourse.findFirst({ where: { id, ...learnerCourseWhere(s) }, select: { id: true, title: true, emoji: true, exam: true, passScore: true } });
  const exam = asQuiz(c?.exam);
  if (!c || !exam) notFound();
  const p = (await progressFor(s.user.id, [id])).get(id)!;
  if (p.done < p.lessons && !p.examPassed) redirect(`/academy/course/${id}`);
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <Link href={`/academy/course/${id}`} className="text-sm text-violet-700">‹ {c.title}</Link>
      <h1 className="text-2xl font-bold text-slate-900">{c.emoji} Final quiz</h1>
      <p className="text-slate-600">{exam.questions.length} questions. Pass with {c.passScore}% to earn the certificate.</p>
      <QuizRunner target={{ courseId: id }} questions={exam.questions.map((x) => ({ q: x.q, choices: shuffled(x.choices) }))} pass={c.passScore} courseHref={`/academy/course/${id}`} next={{ href: "/academy/certificates", label: "My certificates" }} />
    </div>
  );
}
