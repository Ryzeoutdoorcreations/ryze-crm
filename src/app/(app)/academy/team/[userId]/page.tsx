import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManageAcademy, teamReport, teamRolesFor } from "@/lib/academy-server";
import { Bar, DueChip, azDate } from "@/components/academy/ui";
import { SKILLS, type Skill } from "@/lib/academy";
import { addAssignmentAction } from "../../actions";

/** One person's training: courses, due dates, quiz scores, certificates and sales practice. */
export default async function PersonPage({ params }: { params: Promise<{ userId: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const { userId } = await params;
  const u = await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, createdAt: true, role: { select: { key: true, name: true } } } });
  const roles = teamRolesFor(s.user.role.key);
  if (!u || !(roles === null || roles.includes(u.role.key))) notFound();
  const [r] = await teamReport([u]);
  const [attempts, certs, plays, courses] = await Promise.all([
    db.academyAttempt.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, score: true, passed: true, createdAt: true, lessonId: true, courseId: true } }),
    db.academyCertificate.findMany({ where: { userId }, orderBy: { issuedAt: "desc" }, include: { course: { select: { title: true } } } }),
    db.academyRoleplay.findMany({ where: { userId, endedAt: { not: null } }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, focus: true, score: true, createdAt: true } }),
    canManageAcademy(s.user.role.key) ? db.academyCourse.findMany({ where: { status: "published" }, orderBy: { title: "asc" }, select: { id: true, title: true } }) : Promise.resolve([]),
  ]);
  const names = new Map<string, string>();
  for (const l of await db.academyLesson.findMany({ where: { id: { in: attempts.flatMap((a) => (a.lessonId ? [a.lessonId] : [])) } }, select: { id: true, title: true } })) names.set(l.id, l.title);
  for (const c of await db.academyCourse.findMany({ where: { id: { in: attempts.flatMap((a) => (a.courseId ? [a.courseId] : [])) } }, select: { id: true, title: true } })) names.set(c.id, `${c.title} (final quiz)`);
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <Link href="/academy/team" className="text-sm text-violet-700">‹ Team progress</Link>
      <header><h1 className="text-2xl font-bold text-slate-900">{u.name}</h1><p className="text-slate-600">{u.role.name} · {r.pct}% of assigned training · {r.avgScore != null ? `${r.avgScore}% average score` : "no quizzes yet"}</p></header>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">Assigned courses</h2>
        <ul className="divide-y divide-slate-100">
          {r.courses.map((c) => (
            <li key={c.courseId} className="px-4 py-3">
              <div className="flex items-center justify-between gap-2"><span className="font-medium text-slate-900">{c.title}</span><DueChip dueAt={c.dueAt} done={!!c.certified} /></div>
              <div className="mt-1.5 flex items-center gap-2"><div className="flex-1"><Bar pct={c.pct} tone={c.overdue ? "bg-rose-500" : "bg-emerald-500"} /></div><span className="text-xs text-slate-500">{c.pct}%</span></div>
            </li>
          ))}
          {!r.courses.length && <li className="px-4 py-3 text-sm text-slate-500">Nothing assigned.</li>}
        </ul>
        {courses.length > 0 && (
          <form action={addAssignmentAction} className="flex flex-wrap gap-2 border-t border-slate-100 bg-slate-50 p-3 text-sm">
            <input type="hidden" name="who" value={`user:${u.id}`} />
            <select name="courseId" required className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2">{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
            <input name="dueDays" type="number" min={1} placeholder="Due in days" className="w-28 rounded-xl border border-slate-300 bg-white px-3 py-2" />
            <button className="rounded-xl bg-violet-700 px-3 py-2 font-semibold text-white">Assign</button>
          </form>
        )}
      </section>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">Quiz results</h2>
        <ul className="divide-y divide-slate-100 text-sm">
          {attempts.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
              <span className="min-w-0 truncate">{names.get(a.lessonId ?? a.courseId ?? "") ?? "Quiz"}</span>
              <span className="shrink-0 text-slate-500">{azDate(a.createdAt)} · <b className={a.passed ? "text-emerald-700" : "text-rose-700"}>{a.score}%</b></span>
            </li>
          ))}
          {!attempts.length && <li className="px-4 py-3 text-slate-500">No quizzes taken yet.</li>}
        </ul>
      </section>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">Certificates</h2>
        <ul className="divide-y divide-slate-100 text-sm">
          {certs.map((c) => <li key={c.id}><Link href={`/academy/certificate/${c.id}`} className="flex justify-between px-4 py-2.5"><span>🏅 {c.course.title}</span><span className="text-slate-500">{azDate(c.issuedAt)}</span></Link></li>)}
          {!certs.length && <li className="px-4 py-3 text-slate-500">None yet.</li>}
        </ul>
      </section>
      {plays.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">Sales practice</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {plays.map((p) => <li key={p.id}><Link href={`/academy/roleplay/${p.id}`} className="flex justify-between px-4 py-2.5"><span>🎭 {SKILLS[p.focus as Skill] ?? p.focus}</span><span className="text-slate-500">{azDate(p.createdAt)}{p.score != null ? ` · ${p.score}/100` : ""}</span></Link></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
