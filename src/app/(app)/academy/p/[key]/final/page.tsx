import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { learnerCourseWhere } from "@/lib/academy-server";
import { drawQuestions, programFor, programStatus } from "@/lib/academy-program";
import { QuizRunner } from "@/components/academy/quiz";

export const dynamic = "force-dynamic";

/** A program's comprehensive final assessment: questions drawn from every step's lesson checks, new set each time. */
export default async function ProgramFinalPage({ params }: { params: Promise<{ key: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const { key } = await params;
  const program = await programFor(s, key);
  if (!program) notFound();
  const cat = await db.academyCategory.findUnique({ where: { id: program.categoryId }, select: { slug: true } });
  const st = await programStatus(s.user.id, program);
  if (st.done < st.lessons || !st.lessons) redirect(`/academy/c/${cat?.slug ?? ""}`);
  const courseIds = (await db.academyCourse.findMany({ where: { categoryId: program.categoryId, ...learnerCourseWhere(s) }, select: { id: true } })).map((c) => c.id);
  const qs = await drawQuestions(courseIds, program.finalDraw);
  const back = `/academy/c/${cat?.slug ?? ""}`;
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <Link href={back} className="text-sm text-violet-700">‹ {program.title}</Link>
      <h1 className="text-2xl font-bold text-slate-900">📝 Comprehensive final assessment</h1>
      <p className="text-slate-600">{qs.length} questions drawn from all {st.courses.length} steps (new questions every time). Pass with {program.finalPass}%.{st.finalBest != null ? ` Your best so far: ${st.finalBest}%.` : ""}</p>
      <QuizRunner target={{ programId: program.id }} drawn={qs.map((q) => q.lessonId)} questions={qs.map((q) => ({ q: q.q, choices: q.choices }))} pass={program.finalPass}
        courseHref={back} backLabel={`Back to ${program.title}`} doneText="You passed and earned your certification!" />
    </div>
  );
}
