import Link from "next/link";
import { Bar, azDate } from "@/components/academy/ui";
import { PROGRAM_CULTURE, asReqs, certificateName, type CourseGuide, type ProgramStatus } from "@/lib/academy-program";

type Program = { id: string; key: string; title: string; finalDraw: number; finalPass: number; requirements: unknown };

/** Overall status of a training program for one person: progress, certification checklist, final exam, resources. */
export function ProgramPanel({ program, st, manage, team }: { program: Program; st: ProgramStatus; manage: boolean; team: boolean }) {
  const culture = PROGRAM_CULTURE[program.key];
  const status = st.cert ? "Certified" : st.pct >= 100 ? "Lessons complete" : st.done > 0 ? "In Progress" : "Not Started";
  const tone = st.cert ? "bg-emerald-100 text-emerald-800" : st.done > 0 ? "bg-sky-100 text-sky-800" : "bg-slate-100 text-slate-700";
  const finalOpen = st.lessons > 0 && st.done >= st.lessons;
  const showFinal = asReqs(program.requirements).finalExam;

  const base = `/academy/p/${program.key}`;
  const reqs = asReqs(program.requirements);
  const situational = !!culture?.situational;
  return (
    <section className="space-y-3">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Your progress</h2>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{status}</span>
        </div>
        <div className="mt-2 flex justify-between text-sm text-slate-600"><span>{st.pct}% of lessons</span><span>{st.done}/{st.lessons} lessons</span></div>
        <Bar pct={st.pct} />
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            [situational ? "Courses completed" : "Steps completed", `${st.coursesDone} of ${st.courses.filter((c) => !c.optional).length}`],
            [situational ? "Course assessments" : "Step assessments", `${st.examsPassed} of ${st.examsTotal} passed`],
            st.sims ? ["Onyx simulations", situational && !reqs.simulations ? `${st.sims.passed.length} of ${st.sims.total} passed` : `${st.sims.passed.length} of ${st.sims.settings.simMin} passed`] : ["Final assessment", st.finalPassed ? `Passed (${st.finalBest}%)` : st.finalBest != null ? `Best ${st.finalBest}%` : "Not taken"],
            situational && !reqs.managerSignoff ? ["Certificate", st.cert ? azDate(st.cert.issuedAt) : "Not yet"] : ["Roleplay sign-off", st.signoff ? azDate(st.signoff.at) : "Not yet"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-slate-50 px-3 py-2"><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{k}</p><p className="text-sm font-semibold text-slate-900">{v}</p></div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="font-semibold text-slate-900">🏅 {certificateName(program)}</h2>
          <ul className="mt-2 space-y-1.5 text-sm">
            {st.checks.map((c) => (
              <li key={c.key} className="flex items-start gap-2">
                <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${c.ok ? "bg-emerald-500 text-white" : "border border-slate-300 text-transparent"}`}>✓</span>
                <span className={c.ok ? "text-slate-900" : "text-slate-600"}>{c.label}</span>
              </li>
            ))}
          </ul>
          {st.cert ? (
            <Link href={`${base}/certificate`} className="mt-3 block rounded-xl bg-emerald-600 py-2.5 text-center font-semibold text-white">View certificate · {azDate(st.cert.issuedAt)}</Link>
          ) : st.eligible ? (
            <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Every requirement is met. Your certificate is being issued.</p>
          ) : <p className="mt-3 text-xs text-slate-500">The certificate is issued automatically once every requirement above is met.</p>}
        </div>
        {st.sims && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <h2 className="font-semibold text-slate-900">🤖 {situational ? "Onyx Situational Simulator" : "Onyx AI Sales Simulator"}</h2>
            <p className="mt-1 text-sm text-slate-600">{st.sims.total} {situational ? "real-world situations" : "fictional homeowners"} · {st.sims.passed.length} passed{st.sims.missing.length ? ` · still required: ${st.sims.missing.join(", ")}` : ""}{situational && !reqs.simulations ? " · practice, not required for the certificate" : ""}</p>
            <Link href={`${base}/simulator`} className="mt-3 block rounded-xl bg-violet-700 py-2.5 text-center font-semibold text-white">Open the simulator</Link>
          </div>
        )}
        {showFinal && <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="font-semibold text-slate-900">📝 Comprehensive final assessment</h2>
          <p className="mt-1 text-sm text-slate-600">{program.finalDraw} questions drawn from all {st.courses.length} courses · pass with {program.finalPass}%{st.finalBest != null ? ` · your best: ${st.finalBest}%${st.finalPassed ? " ✓" : ""}` : ""}</p>
          {finalOpen
            ? <Link href={`${base}/final`} className="mt-3 block rounded-xl bg-violet-700 py-2.5 text-center font-semibold text-white">{st.finalBest != null ? "Take it again" : "Take the final assessment"}</Link>
            : <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-500">Finish every lesson in all {st.courses.length} steps to unlock it.</p>}
        </div>}
      </div>

      <div className={`grid grid-cols-2 gap-2 ${situational ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}>
        <Link href={`${base}/reference`} className="rounded-2xl border border-slate-200 bg-white p-3 text-center"><span className="block text-2xl" aria-hidden>📚</span><span className="text-sm font-semibold text-slate-900">Quick Reference</span></Link>
        {st.sims ? <Link href={`${base}/simulator`} className="rounded-2xl border border-slate-200 bg-white p-3 text-center"><span className="block text-2xl" aria-hidden>🤖</span><span className="text-sm font-semibold text-slate-900">Onyx Simulator</span></Link>
          : <Link href="/academy/roleplay" className="rounded-2xl border border-slate-200 bg-white p-3 text-center"><span className="block text-2xl" aria-hidden>🎭</span><span className="text-sm font-semibold text-slate-900">Roleplay Center</span></Link>}
        {!situational && <Link href={`${base}/reference/discount-calculator`} className="rounded-2xl border border-slate-200 bg-white p-3 text-center"><span className="block text-2xl" aria-hidden>🧮</span><span className="text-sm font-semibold text-slate-900">Discount Calculator</span></Link>}
        {team ? <Link href="/academy/team" className="rounded-2xl border border-slate-200 bg-white p-3 text-center"><span className="block text-2xl" aria-hidden>👥</span><span className="text-sm font-semibold text-slate-900">Team progress</span></Link>
          : <Link href="/academy/certificates" className="rounded-2xl border border-slate-200 bg-white p-3 text-center"><span className="block text-2xl" aria-hidden>🏅</span><span className="text-sm font-semibold text-slate-900">My certificates</span></Link>}
      </div>
      {manage && <Link href={`${base}/manage`} className="block rounded-xl border border-slate-300 bg-white py-2.5 text-center text-sm font-semibold text-slate-800">⚙️ Program settings: certification requirements, final assessment, Quick Reference</Link>}

      {culture && (
        <div className="rounded-2xl bg-slate-900 p-4 text-white sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300">Ryze core values</p>
          <ul className="mt-2 flex flex-wrap gap-1.5">{culture.values.map((v) => <li key={v} className="rounded-full bg-white/10 px-3 py-1 text-sm">{v}</li>)}</ul>
          <p className="mt-3 text-lg font-semibold">{culture.tagline}</p>
        </div>
      )}
    </section>
  );
}

/** A sales step's objective and non-negotiable standard (top of the course page). */
export function GuideIntro({ guide }: { guide: CourseGuide }) {
  if (!guide.objective && !guide.standard) return null;
  return (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      {guide.objective && <><h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Objective</h2><p className="text-[15px] text-slate-800">{guide.objective}</p></>}
      {guide.standard && (
        <div className="rounded-xl border-l-4 border-violet-700 bg-violet-50 px-4 py-3">
          <p className="mb-1 text-xs font-bold uppercase tracking-wider text-violet-800">🛡️ {guide.review ? "Course execution standard" : "Non-negotiable standard"}</p>
          <p className="text-[15px] font-medium text-slate-900">{guide.standard}</p>
        </div>
      )}
    </section>
  );
}

/** Common mistakes, the sales execution checklist and this step's roleplays (after the lessons). */
export function GuideDetails({ guide, scenarios, practiced, sims = [], simBase }: { guide: CourseGuide; scenarios: { id: string; title: string; expected: string }[]; practiced: Set<string>; sims?: { id: string; key: string; title: string; opening: string; passed: boolean }[]; simBase?: string }) {
  return (
    <>
      {sims.length > 0 && simBase && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-4 py-3">
            <h2 className="font-semibold text-slate-900">🤖 Assigned Onyx practice</h2>
            <p className="text-sm text-slate-500">{sims.filter((x) => x.passed).length} of {sims.length} passed in the simulator</p>
          </div>
          <ul className="divide-y divide-slate-100">
            {sims.map((x) => (
              <li key={x.id}><Link href={`${simBase}#sim-${x.id}`} className="flex items-center gap-3 px-4 py-3 active:bg-slate-50">
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${x.passed ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{x.passed ? "✓" : "🤖"}</span>
                <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium text-slate-900">{x.key} · {x.title}</span><span className="block truncate text-sm italic text-slate-500">&ldquo;{x.opening}&rdquo;</span></span>
                <span className="text-slate-400">›</span>
              </Link></li>
            ))}
          </ul>
        </section>
      )}
      {guide.review && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="font-semibold text-slate-900">🧑‍🏫 Practical review</h2>
          <p className="mt-1 text-[15px] text-slate-800">{guide.review}</p>
        </section>
      )}
      {!!guide.mistakes?.length && (
        <section className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4 sm:p-5">
          <h2 className="font-semibold text-rose-900">⚠️ Common mistakes</h2>
          <ul className="mt-2 grid gap-1.5 text-sm text-rose-950 sm:grid-cols-2">{guide.mistakes.map((m) => <li key={m} className="flex gap-2"><span aria-hidden>✗</span>{m}</li>)}</ul>
        </section>
      )}
      {!!guide.checklist?.length && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 className="font-semibold text-slate-900">✅ Sales execution checklist</h2>
          <p className="text-sm text-slate-500">What every appointment is evaluated on for this step. Use it to review your own appointments and recordings.</p>
          <ol className="mt-2 space-y-1.5 text-sm">{guide.checklist.map((c, i) => <li key={c} className="flex gap-2"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600">{i + 1}</span><span className="text-slate-800">{c[0].toUpperCase() + c.slice(1)}</span></li>)}</ol>
        </section>
      )}
      {scenarios.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-4 py-3">
            <h2 className="font-semibold text-slate-900">🎭 Roleplays for this step</h2>
            <p className="text-sm text-slate-500">{scenarios.filter((x) => practiced.has(x.id)).length} of {scenarios.length} practiced</p>
          </div>
          <ul className="divide-y divide-slate-100">
            {scenarios.map((x) => (
              <li key={x.id}><Link href={`/academy/roleplay?open=${x.id}#s-${x.id}`} className="flex items-center gap-3 px-4 py-3 active:bg-slate-50">
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${practiced.has(x.id) ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{practiced.has(x.id) ? "✓" : "🎭"}</span>
                <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium text-slate-900">{x.title}</span><span className="block truncate text-sm text-slate-500">{x.expected}</span></span>
                <span className="text-slate-400">›</span>
              </Link></li>
            ))}
          </ul>
        </section>
      )}
      {guide.closing && <p className="text-center text-lg font-semibold text-slate-900">{guide.closing}</p>}
    </>
  );
}
