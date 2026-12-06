import Link from "next/link";
import { Bar, azDate } from "@/components/academy/ui";
import { certificateName, type ProgramRow, type ProgramStatus } from "@/lib/academy-program";
import { addCoachingAction, coachReassignAction, signoffAction } from "@/app/(app)/academy/program-actions";

type Note = { id: string; note: string; rating: number | null; createdAt: Date; coach: string; step?: string; scenario?: string };
type Reset = { id: string; createdAt: Date; step: string; by: string; lessons: number; certified: boolean };
const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm";

/**
 * A manager's view of one person in a training program (Ryze 10-Step Sales Process): status, per-step numbers,
 * which steps need coaching, coaching notes, roleplay sign-off and "reassign a step" by weakness. History (resets with
 * what the person had before, sign-offs, notes) is listed, never deleted.
 */
export function ProgramCoach({ program, user, row, st, guides, scenarios, notes, signoffs, resets, canCoach }: {
  program: { id: string; key: string; title: string }; user: { id: string; name: string }; row: ProgramRow; st: ProgramStatus;
  guides: { id: string; coachFor?: string }[]; scenarios: { id: string; title: string; courseId: string | null }[];
  notes: Note[]; signoffs: { id: string; createdAt: Date; by: string; note: string }[]; resets: Reset[]; canCoach: boolean;
}) {
  const ret = `/academy/team/${user.id}#program-${program.key}`;
  const coachFor = (id: string) => guides.find((g) => g.id === id)?.coachFor;
  return (
    <section id={`program-${program.key}`} className="scroll-mt-20 space-y-3">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-900">🤝 {program.title}</h2>
          {st.cert ? <Link href={`/academy/p/${program.key}/certificate?u=${user.id}`} className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">🏆 Certified {azDate(st.cert.issuedAt)} ›</Link>
            : <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">{row.started ? "In Progress" : "Not Started"}</span>}
        </div>
        <div className="mt-2 flex items-center gap-2"><div className="flex-1"><Bar pct={row.pct} /></div><span className="text-xs text-slate-500">{row.done}/{row.lessons} lessons</span></div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ["First-attempt accuracy", row.firstTryPct != null ? `${row.firstTryPct}%` : "–"],
            ["Failed attempts", String(row.failed)],
            ["Roleplays practiced", `${row.practiced} of ${row.scenarios}`],
            ["Final assessment", row.finalPassed ? `Passed ${row.finalBest}%` : row.finalBest != null ? `Best ${row.finalBest}%` : "Not taken"],
          ].map(([k, v]) => <div key={k} className="rounded-xl bg-slate-50 px-3 py-2"><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{k}</p><p className="text-sm font-semibold text-slate-900">{v}</p></div>)}
        </div>
        <ul className="mt-3 space-y-1 text-sm">
          {st.checks.map((c) => <li key={c.key} className={c.ok ? "text-emerald-800" : "text-slate-600"}>{c.ok ? "✓" : "○"} {c.label}</li>)}
        </ul>
        {!st.cert && <p className="mt-1 text-xs text-slate-500">{certificateName(program)} is issued automatically when every requirement is met.</p>}
      </div>

      {row.weak.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">Needs coaching</p>
          <ul className="mt-1 space-y-0.5">{row.weak.map((w) => <li key={w.courseId}>{w.title}: {w.firstTryPct != null ? `${w.firstTryPct}% first try` : ""}{w.examFails ? ` · ${w.examFails} failed assessment${w.examFails === 1 ? "" : "s"}` : ""}</li>)}</ul>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <h3 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">By step</h3>
        <ul className="divide-y divide-slate-100 text-sm">
          {row.steps.map((x) => (
            <li key={x.courseId} className="px-4 py-2.5">
              <div className="flex items-center justify-between gap-2"><Link href={`/academy/course/${x.courseId}`} className="font-medium text-slate-900">{x.title}</Link>{x.weak && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">Weak</span>}</div>
              <p className="text-xs text-slate-500">{x.done}/{x.lessons} lessons · {x.firstTryPct != null ? `${x.firstTryPct}% first try` : "no checks yet"} · {x.wrongTries} wrong {x.wrongTries === 1 ? "try" : "tries"} · assessment {x.examPassed ? "passed" : x.examFails ? `failed ${x.examFails}×` : "not passed yet"} · 🎭 {x.practiced}/{x.scenarios}</p>
            </li>
          ))}
        </ul>
      </div>

      {canCoach && (
        <div className="grid gap-3 lg:grid-cols-2">
          <form action={coachReassignAction} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="font-semibold text-slate-900">🎯 Sales coaching: reassign a step</h3>
            <p className="text-xs text-slate-500">Sends {user.name} back through one step. What they had before is saved in the history below, and their quiz answers stay on record.</p>
            <input type="hidden" name="userId" value={user.id} /><input type="hidden" name="ret" value={ret} />
            <select name="courseId" required className={field} defaultValue={row.weak[0]?.courseId ?? ""}>
              <option value="" disabled>Pick the weakness</option>
              {row.steps.map((x) => <option key={x.courseId} value={x.courseId}>{coachFor(x.courseId) ? `${coachFor(x.courseId)} → ` : ""}{x.title}</option>)}
            </select>
            <div className="grid grid-cols-[7rem_1fr] gap-2">
              <input name="days" type="number" min={1} max={90} defaultValue={7} className={field} aria-label="Due in days" />
              <input name="note" placeholder="Why (optional)" className={field} />
            </div>
            <button className="w-full rounded-xl bg-amber-600 py-2.5 font-semibold text-white">Reassign step (due in the days above)</button>
          </form>
          <form action={signoffAction} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="font-semibold text-slate-900">✅ Roleplay competency sign-off</h3>
            <p className="text-xs text-slate-500">Approve once {user.name} has shown they can run the 10 steps in roleplay. {st.signoff ? `Last approved ${azDate(st.signoff.at)}.` : "Not approved yet."}</p>
            <input type="hidden" name="userId" value={user.id} /><input type="hidden" name="programId" value={program.id} /><input type="hidden" name="ret" value={ret} />
            <input name="note" placeholder="Note (optional)" className={field} />
            <button className="w-full rounded-xl bg-emerald-600 py-2.5 font-semibold text-white">Approve roleplay competency</button>
          </form>
          <form action={addCoachingAction} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-2">
            <h3 className="font-semibold text-slate-900">📝 Coaching feedback</h3>
            <input type="hidden" name="userId" value={user.id} /><input type="hidden" name="ret" value={ret} />
            <div className="grid gap-2 sm:grid-cols-3">
              <select name="courseId" className={field} defaultValue=""><option value="">Any step</option>{row.steps.map((x) => <option key={x.courseId} value={x.courseId}>{x.title}</option>)}</select>
              <select name="scenarioId" className={field} defaultValue=""><option value="">No specific roleplay</option>{scenarios.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select>
              <select name="rating" className={field} defaultValue=""><option value="">No rating</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)}{"☆".repeat(5 - n)}</option>)}</select>
            </div>
            <textarea name="note" required rows={3} placeholder="What went well, what to work on" className={field} />
            <button className="w-full rounded-xl bg-violet-700 py-2.5 font-semibold text-white">Save feedback</button>
          </form>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <h3 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">Coaching history</h3>
        <ul className="divide-y divide-slate-100 text-sm">
          {notes.map((n) => (
            <li key={n.id} className="px-4 py-2.5">
              <p className="text-xs text-slate-500">{azDate(n.createdAt)} · {n.coach}{n.step ? ` · ${n.step}` : ""}{n.scenario ? ` · 🎭 ${n.scenario}` : ""}{n.rating ? ` · ${"★".repeat(n.rating)}` : ""}</p>
              <p className="whitespace-pre-line text-slate-800">{n.note}</p>
            </li>
          ))}
          {signoffs.map((x) => <li key={x.id} className="px-4 py-2.5"><p className="text-xs text-slate-500">{azDate(x.createdAt)} · {x.by}</p><p className="text-emerald-800">✅ Roleplay competency approved{x.note ? `: ${x.note}` : ""}</p></li>)}
          {resets.map((x) => <li key={x.id} className="px-4 py-2.5"><p className="text-xs text-slate-500">{azDate(x.createdAt)} · {x.by}</p><p className="text-slate-800">↺ {x.step} reset. Before: {x.lessons} lesson{x.lessons === 1 ? "" : "s"} done{x.certified ? ", completed" : ""}.</p></li>)}
          {!notes.length && !signoffs.length && !resets.length && <li className="px-4 py-3 text-slate-500">Nothing yet.</li>}
        </ul>
      </div>
    </section>
  );
}
