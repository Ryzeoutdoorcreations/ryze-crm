import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManageAcademy, checkStatsFor, progressFor, teamReport, teamRolesFor } from "@/lib/academy-server";
import { Bar, DueChip, azDate } from "@/components/academy/ui";
import { LEARN_STATES, SKILLS, learnState, type Skill } from "@/lib/academy";
import { addAssignmentAction, resetCourseAction } from "../../actions";
import { asGuide, programSims, programStatus, programTeamReport } from "@/lib/academy-program";
import { ProgramCoach } from "@/components/academy/program-coach";

/** One person's training: courses, due dates, quiz scores, certificates and sales practice. */
export default async function PersonPage({ params, searchParams }: { params: Promise<{ userId: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const { userId } = await params;
  const { ok, err } = await searchParams;
  const admin = canManageAcademy(s.user.role.key);
  const u = await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, createdAt: true, role: { select: { key: true, name: true } } } });
  const roles = teamRolesFor(s.user.role.key);
  if (!u || !(roles === null || roles.includes(u.role.key))) notFound();
  const [r] = await teamReport([u]);
  const [attempts, certs, plays, courses] = await Promise.all([
    db.academyAttempt.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, score: true, passed: true, createdAt: true, lessonId: true, courseId: true, programId: true } }),
    db.academyCertificate.findMany({ where: { userId }, orderBy: { issuedAt: "desc" }, include: { course: { select: { title: true } } } }),
    db.academyRoleplay.findMany({ where: { userId, endedAt: { not: null } }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, focus: true, score: true, createdAt: true } }),
    canManageAcademy(s.user.role.key) ? db.academyCourse.findMany({ where: { status: "published" }, orderBy: { title: "asc" }, select: { id: true, title: true } }) : Promise.resolve([]),
  ]);
  // Courses they started but weren't assigned, and archived courses (history kept for the office).
  const touched = await db.academyCourse.findMany({ where: { OR: [{ modules: { some: { lessons: { some: { progress: { some: { userId } } } } } } }, { certificates: { some: { userId } } }] },
    select: { id: true, title: true, status: true }, orderBy: { title: "asc" } });
  const assignedIds = new Set(r.courses.map((c) => c.courseId));
  const others = touched.filter((c) => c.status === "published" && !assignedIds.has(c.id));
  const archived = touched.filter((c) => c.status === "archived");
  const allIds = [...assignedIds, ...touched.map((c) => c.id)];
  const [prog, checks] = await Promise.all([progressFor(userId, allIds), checkStatsFor(userId, allIds)]);
  const names = new Map<string, string>();
  for (const l of await db.academyLesson.findMany({ where: { id: { in: attempts.flatMap((a) => (a.lessonId ? [a.lessonId] : [])) } }, select: { id: true, title: true } })) names.set(l.id, l.title);
  for (const c of await db.academyCourse.findMany({ where: { id: { in: attempts.flatMap((a) => (a.courseId ? [a.courseId] : [])) } }, select: { id: true, title: true } })) names.set(c.id, `${c.title} (final)`);
  const finalNames = new Map((await db.academyProgram.findMany({ select: { id: true, title: true } })).map((p) => [p.id, `${p.title} (comprehensive final)`]));
  // Training programs (Ryze 10-Step Sales Process) this person is in: coaching panel.
  const programPanels = await Promise.all((await db.academyProgram.findMany({ orderBy: { createdAt: "asc" } })).map(async (pg) => {
    const row = (await programTeamReport(pg, [u.id])).get(u.id)!;
    const inIt = row.started || r.courses.some((c) => row.steps.some((x) => x.courseId === c.courseId));
    if (!inIt) return null;
    const stepIds = row.steps.map((x) => x.courseId);
    const simList = await programSims(pg.categoryId);
    const simRuns = simList.length ? await db.academyRoleplay.findMany({ where: { userId: u.id, kind: "sim", scenarioId: { in: simList.map((x) => x.id) } }, orderBy: { createdAt: "desc" }, take: 30,
      select: { id: true, scenarioId: true, score: true, passed: true, status: true, endedAt: true, createdAt: true, review: true } }) : [];
    const [st, guides, scenarios, notes, signoffs, resets] = await Promise.all([
      programStatus(u.id, pg),
      db.academyCourse.findMany({ where: { id: { in: stepIds } }, select: { id: true, guide: true } }),
      db.academyScenario.findMany({ where: { courseId: { in: stepIds }, active: true }, orderBy: { order: "asc" }, select: { id: true, title: true, courseId: true } }),
      db.academyCoaching.findMany({ where: { userId: u.id, OR: [{ courseId: { in: stepIds } }, { courseId: null, ...(simList.length ? {} : { kind: { not: "sim" } }) }] }, orderBy: { createdAt: "desc" }, take: 50 }),
      db.academySignoff.findMany({ where: { userId: u.id, programId: pg.id }, orderBy: { createdAt: "desc" } }),
      db.academyReset.findMany({ where: { userId: u.id, courseId: { in: stepIds } }, orderBy: { createdAt: "desc" } }),
    ]);
    const people = new Map((await db.user.findMany({ where: { id: { in: [...notes.map((n) => n.coachId), ...signoffs.map((x) => x.managerId), ...resets.flatMap((x) => (x.resetById ? [x.resetById] : []))] } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
    const stepTitle = (id: string | null) => row.steps.find((x) => x.courseId === id)?.title;
    return <ProgramCoach key={pg.id} program={pg} user={u} row={row} st={st} canCoach={u.id !== s.user.id || admin}
      sims={simList.map((x) => ({ id: x.id, key: x.key ?? "", title: x.title }))} simRuns={simRuns.map((r) => ({ ...r, reviewed: Array.isArray(r.review) && r.review.length > 0 }))}
      guides={guides.map((g) => ({ id: g.id, coachFor: asGuide(g.guide).coachFor }))} scenarios={scenarios}
      notes={notes.map((n) => ({ id: n.id, note: n.note, rating: n.rating, createdAt: n.createdAt, coach: people.get(n.coachId) ?? "Manager", step: stepTitle(n.courseId), scenario: scenarios.find((x) => x.id === n.scenarioId)?.title ?? simList.find((x) => x.id === n.scenarioId)?.title }))}
      signoffs={signoffs.map((x) => ({ id: x.id, createdAt: x.createdAt, by: people.get(x.managerId) ?? "Manager", note: x.note }))}
      resets={resets.map((x) => { const snap = (x.snapshot ?? {}) as { lessons?: unknown[]; certificate?: unknown }; return { id: x.id, createdAt: x.createdAt, step: stepTitle(x.courseId) ?? "Step", by: (x.resetById && people.get(x.resetById)) || "Manager", lessons: snap.lessons?.length ?? 0, certified: !!snap.certificate }; })} />;
  }));
  function CourseRow({ id, title, chip, overdue, past }: { id: string; title: string; chip?: React.ReactNode; overdue?: boolean; past?: boolean }) {
    const p = prog.get(id) ?? { lessons: 0, done: 0, pct: 0, certified: null, examPassed: false, hasExam: false };
    const st = learnState(p), ck = checks.get(id);
    return (
      <li className="px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-slate-900">{title}</span>
          <span className="flex shrink-0 gap-1.5"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${LEARN_STATES[st].tone}`}>{LEARN_STATES[st].label}</span>{chip}</span>
        </div>
        <div className="mt-1.5 flex items-center gap-2"><div className="flex-1"><Bar pct={p.pct} tone={overdue ? "bg-rose-500" : past ? "bg-slate-400" : "bg-emerald-500"} /></div><span className="text-xs text-slate-500">{p.pct}%</span></div>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>{p.done}/{p.lessons} lessons{ck?.answered ? ` · knowledge checks ${ck.firstTryPct}% right first try · ${ck.wrongTries} wrong ${ck.wrongTries === 1 ? "try" : "tries"}` : ""}{p.certified ? ` · completed ${azDate(p.certified)}` : ""}</span>
          {admin && !past && p.done > 0 && (
            <details className="confirm-pop inline-block">
              <summary className="cursor-pointer list-none font-semibold text-rose-700">↺ Reset</summary>
              <div className="confirm-pop-panel space-y-3 rounded-2xl bg-white p-5 text-sm text-slate-700 shadow-xl" role="dialog">
                <p className="font-semibold text-slate-900">Reset {u!.name}&apos;s progress in {title}?</p>
                <p>Their finished lessons{p.certified ? " and completion" : ""} are cleared so they take it again. Their past quiz answers stay on record.</p>
                <form action={resetCourseAction} className="flex gap-2">
                  <input type="hidden" name="userId" value={u!.id} /><input type="hidden" name="courseId" value={id} />
                  <button className="flex-1 rounded-xl bg-rose-600 py-2.5 font-semibold text-white">Reset training</button>
                </form>
              </div>
            </details>
          )}
        </div>
      </li>
    );
  }
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      {ok && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">✓ {ok}</p>}
      {err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800">{err}</p>}
      <Link href="/academy/team" className="text-sm text-violet-700">‹ Team progress</Link>
      <header><h1 className="text-2xl font-bold text-slate-900">{u.name}</h1><p className="text-slate-600">{u.role.name} · {r.pct}% of assigned training · {r.avgScore != null ? `${r.avgScore}% average score` : "no quizzes yet"}</p></header>
      {programPanels}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">Assigned courses</h2>
        <ul className="divide-y divide-slate-100">
          {r.courses.map((c) => (
            <CourseRow key={c.courseId} id={c.courseId} title={c.title} chip={<DueChip dueAt={c.dueAt} done={!!c.certified} />} overdue={c.overdue} />
          ))}
          {!r.courses.length && <li className="px-4 py-3 text-sm text-slate-500">Nothing assigned.</li>}
        </ul>
        {courses.length > 0 && (
          <form action={addAssignmentAction} className="flex flex-wrap gap-2 border-t border-slate-100 bg-slate-50 p-3 text-sm">
            <input type="hidden" name="who" value={`user:${u.id}`} /><input type="hidden" name="ret" value={`/academy/team/${u.id}`} />
            <select name="courseId" required className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2">{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
            <input name="dueDays" type="number" min={1} placeholder="Due in days" className="w-28 rounded-xl border border-slate-300 bg-white px-3 py-2" />
            <button className="rounded-xl bg-violet-700 px-3 py-2 font-semibold text-white">Assign</button>
          </form>
        )}
      </section>
      {others.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">Other courses started</h2>
          <ul className="divide-y divide-slate-100">{others.map((c) => <CourseRow key={c.id} id={c.id} title={c.title} />)}</ul>
        </section>
      )}
      {archived.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">Past training <span className="text-sm font-normal text-slate-500">· archived courses, kept for the record</span></h2>
          <ul className="divide-y divide-slate-100">{archived.map((c) => <CourseRow key={c.id} id={c.id} title={c.title} past />)}</ul>
        </section>
      )}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">Quiz results</h2>
        <ul className="divide-y divide-slate-100 text-sm">
          {attempts.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
              <span className="min-w-0 truncate">{names.get(a.lessonId ?? a.courseId ?? "") ?? (a.programId ? finalNames.get(a.programId) : undefined) ?? "Quiz"}</span>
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
