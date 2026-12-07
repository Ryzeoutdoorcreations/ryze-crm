import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { teamRolesFor } from "@/lib/academy-server";
import type { Evaluation, SimEvent, SimTurn } from "@/lib/academy-simulator";
import { isScoring, levelLabel, simPassMark } from "@/lib/academy-simulator";
import { SimChat } from "@/components/academy/sim-chat";
import { naturalVoiceReady } from "@/lib/ai/voice";
import { azDate } from "@/components/academy/ui";
import { reviewSimAction, startSimAction } from "../actions";

const pct = (n: number) => `${n}%`;
type Review = { byName: string; at: string; from: { score: number | null; passed: boolean | null }; to: { score: number | null; passed: boolean }; note: string };

/**
 * One Onyx AI simulation attempt: public scenario details, the conversation, then the structured evaluation.
 * Hidden facts, expected execution and the possible outcome are shown only to managers, and only after it ends.
 */
export default async function SimPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const r = await db.academyRoleplay.findFirst({ where: { id, kind: "sim" } });
  if (!r) notFound();
  const mine = r.userId === s.user.id;
  let manager = false;
  if (!mine) {
    const u = await db.user.findUnique({ where: { id: r.userId }, select: { role: { select: { key: true } } } });
    const roles = teamRolesFor(s.user.role.key);
    if (!(roles === null || (u && roles.includes(u.role.key)))) notFound();
    manager = true;
  }
  const sc = r.scenarioId ? await db.academyScenario.findUnique({ where: { id: r.scenarioId }, select: { id: true, key: true, title: true, level: true, style: true, investment: true, courseId: true, objective: true, rubric: true, stage: true } }) : null;
  // Instructor-only facts: loaded only for a manager, and only once the attempt has ended.
  const notes = manager && r.endedAt && r.scenarioId ? await db.academyScenario.findUnique({ where: { id: r.scenarioId }, select: { hidden: true, expected: true, outcome: true } }) : null;
  const who = mine ? null : await db.user.findUnique({ where: { id: r.userId }, select: { name: true } });
  const ev = r.evaluation as Evaluation | null;
  const events = (r.events as SimEvent[] | null) ?? [];
  const reviews = (r.review as Review[] | null) ?? [];
  const pass = await simPassMark(r.scenarioId);
  const lessonIds = ev?.suggested_lessons.length ? await db.academyLesson.findMany({ where: { legacySlug: { in: ev.suggested_lessons } }, select: { id: true, title: true, legacySlug: true } }) : [];
  const program = sc?.courseId ? await db.academyCourse.findUnique({ where: { id: sc.courseId }, select: { categoryId: true } }).then((c) => c && db.academyProgram.findUnique({ where: { categoryId: c.categoryId } })) : null;
  const nextSim = ev?.next_simulation ? await db.academyScenario.findUnique({ where: { key: ev.next_simulation }, select: { id: true, key: true, title: true } }) : null;
  const back = program ? `/academy/p/${program.key}/simulator` : "/academy";
  const ended = !!r.endedAt;
  const culture = sc?.rubric === "culture";
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <Link href={back} className="text-sm text-violet-700">‹ {culture ? "Onyx Situational Simulator" : "Onyx AI Sales Simulator"}</Link>
      {sp.ok && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">✓ {sp.ok}</p>}
      {sp.err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{sp.err}</p>}
      <header className="rounded-2xl border border-slate-200 bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{sc?.key} · Fictional training scenario{who ? ` · ${who.name}` : ""}</p>
        <h1 className="text-xl font-bold text-slate-900">🤖 {sc?.title ?? "Simulation"}</h1>
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
          {!culture && <span className="rounded-full bg-violet-100 px-2 py-0.5 font-semibold text-violet-800">{sc?.level}</span>}
          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">{sc?.style}</span>
          {sc?.investment != null && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">Simulated project ${sc.investment.toLocaleString("en-US")}</span>}
          {sc?.stage && <span className="rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-800">Stage exercise</span>}
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">Started {azDate(r.createdAt)}</span>
        </div>
        {(sc?.rubric === "assumptive" || culture) && sc?.objective && <p className="mt-2 text-sm text-slate-700"><b>{culture ? "Situation" : "Brief"}:</b> {sc.objective}</p>}
        {!ended && mine && (culture
          ? <p className="mt-2 text-sm text-slate-600">Onyx plays the other person in this situation. Say what you would say or do next, and why, then keep going until it&apos;s resolved. Tap <b>End &amp; get scored</b> when you&apos;re done. Nothing here touches a real customer or record.</p>
          : <p className="mt-2 text-sm text-slate-600">Run it like a real appointment. Use <b>Call MOD (simulated)</b> when you need management. Nothing here touches a real customer, quote or price.</p>)}
      </header>

      {ended && ev && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          {ev.final_score != null || r.score != null ? (
            <div className="flex items-center gap-4">
              <span className={`grid h-20 w-20 shrink-0 place-items-center rounded-full text-2xl font-bold text-white ${r.passed ? "bg-emerald-600" : "bg-rose-600"}`}>{r.score}</span>
              <div>
                <p className="font-semibold text-slate-900">{r.passed ? "Passed" : "Not passed"} · {r.score != null ? levelLabel(r.score) : ""}</p>
                <p className="text-sm text-slate-600">Pass mark {pass} · outcome: {ev.outcome.replace("_", " ")} · {ev.applicable_points} of 100 {ev.rubric === "assumptive" || ev.rubric === "culture" ? "scorecard" : "rubric"} points applied</p>
                {reviews.length > 0 && <p className="text-xs font-semibold text-amber-700">Corrected by a manager</p>}
              </div>
            </div>
          ) : <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700"><b>Incomplete.</b> {ev.missed[0]}</p>}
          {ev.summary && <p className="text-slate-700">{ev.summary}</p>}
          {ev.violations.length > 0 && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-950">
              <p className="font-semibold">{ev.review_required ? "Needs a manager review (not passed, whatever the score)" : `Policy violation${ev.violations.length === 1 ? "" : "s"} (automatic fail)`}</p>
              <ul className="mt-1 space-y-1">{ev.violations.map((v, i) => <li key={i}><b className="capitalize">{v.type}</b>{v.evidence ? `: "${v.evidence}"` : ""}</li>)}</ul>
            </div>
          )}
          {ev.criteria.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr className="text-xs uppercase tracking-wide text-slate-500"><th className="py-1.5 pr-2">Criterion</th><th className="px-2">Weight</th><th className="px-2">Score</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {ev.criteria.map((c) => (
                    <tr key={c.key} className="align-top">
                      <td className="py-2 pr-2"><p className="font-medium text-slate-900">{c.name}</p>{c.justification && <p className="text-xs text-slate-600">{c.justification}</p>}
                        {c.evidence.map((q, i) => <p key={i} className="mt-0.5 text-xs italic text-slate-500">&ldquo;{q}&rdquo;</p>)}</td>
                      <td className="px-2 py-2 text-slate-600">{c.weight}</td>
                      <td className="px-2 py-2 font-semibold">{c.applicable ? <span className={c.level >= 75 ? "text-emerald-700" : c.level >= 50 ? "text-amber-700" : "text-rose-700"}>{ev.rubric === "assumptive" ? `${c.level / 25}/4` : pct(c.level)}</span> : <span className="text-slate-400">N/A</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(ev.strengths?.length || ev.improvements?.length) ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {!!ev.strengths?.length && <div><h2 className="font-semibold text-emerald-800">Strengths</h2><ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">{ev.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
              {!!ev.improvements?.length && <div><h2 className="font-semibold text-amber-800">Improve next time</h2><ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">{ev.improvements.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
            </div>
          ) : null}
          {ev.coaching && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950"><b>Coach:</b> {ev.coaching}</p>}
          {ev.missed.length > 0 && ev.final_score != null && <div><h2 className="font-semibold text-amber-800">Missed opportunities</h2><ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">{ev.missed.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
          {ev.improved_word_track && <div className="rounded-xl border-l-4 border-violet-700 bg-violet-50 px-3 py-2"><p className="text-xs font-bold uppercase tracking-wider text-violet-800">Try saying it this way</p><p className="text-[15px] text-slate-900">{ev.improved_word_track}</p></div>}
          {ev.unverifiable.length > 0 && <div className="text-sm"><p className="font-semibold text-slate-800">Claims to verify with a manager</p><ul className="mt-1 list-disc pl-5 text-slate-600">{ev.unverifiable.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
          {lessonIds.length > 0 && <div><h2 className="font-semibold text-slate-900">Review these lessons</h2><ul className="mt-1 space-y-1 text-sm">{lessonIds.map((l) => <li key={l.id}><Link href={`/academy/lesson/${l.id}`} className="font-medium text-violet-700">{l.legacySlug} · {l.title} ›</Link></li>)}</ul></div>}
          {events.some((e) => e.type !== "ended") && (
            <div className="text-xs text-slate-500"><p className="font-semibold uppercase tracking-wide">Event log</p>
              {events.filter((e) => e.type !== "ended").map((e, i) => <p key={i}>{new Date(e.at).toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" })} · {e.type === "mod_call" ? "Simulated MOD call" : e.type === "mod_approved" ? `Simulated MOD approval: ${e.pct}% total` : e.type === "mod_declined" ? "Simulated MOD declined" : `MOD asked for ${e.pct}%, capped (over 15%)`}</p>)}
            </div>
          )}
          {ev.next_simulation && nextSim && mine && <p className="text-sm text-slate-700">Recommended next: <a href={`${back}#sim-${nextSim.id}`} className="font-semibold text-violet-700">{nextSim.key} {nextSim.title} ›</a></p>}
          {mine && sc && <form action={startSimAction}><input type="hidden" name="scenarioId" value={sc.id} /><input type="hidden" name="ret" value={back} /><button className="w-full rounded-xl bg-violet-700 py-3 font-semibold text-white">↻ Try this simulation again</button></form>}
        </section>
      )}

      {ended && manager && sc && notes && (
        <section className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4 text-sm">
          <h2 className="font-semibold text-slate-900">Instructor notes</h2>
          {notes.hidden && <p><b>Hidden facts:</b> {notes.hidden}</p>}
          <p><b>Expected execution:</b> {notes.expected}</p>
          <p><b>Possible outcome:</b> {notes.outcome}</p>
          <form action={reviewSimAction} className="space-y-2 rounded-xl bg-white p-3">
            <p className="font-semibold text-slate-900">Correct the AI assessment</p>
            <input type="hidden" name="id" value={r.id} />
            <div className="grid grid-cols-2 gap-2">
              <label>Score (0-100)<input name="score" type="number" min={0} max={100} defaultValue={r.score ?? ""} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
              <label>Result<select name="passed" defaultValue={r.passed ? "1" : "0"} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"><option value="1">Passed</option><option value="0">Not passed</option></select></label>
            </div>
            <input name="note" required placeholder="Reason (kept in the audit trail)" className="w-full rounded-xl border border-slate-300 px-3 py-2" />
            <button className="w-full rounded-xl bg-slate-900 py-2.5 font-semibold text-white">Save correction</button>
          </form>
        </section>
      )}
      {reviews.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
          <h2 className="font-semibold text-slate-900">Manager corrections</h2>
          <ul className="mt-1 space-y-1">{reviews.map((x, i) => <li key={i} className="text-slate-700">{azDate(new Date(x.at))} · {x.byName}: {x.from.score ?? "–"} → {x.to.score ?? "–"}, {x.to.passed ? "passed" : "not passed"}. {x.note}</li>)}</ul>
        </section>
      )}
      <SimChat id={r.id} initial={r.messages as SimTurn[]} ended={ended} mine={mine} naturalVoice={naturalVoiceReady()} scoringNow={isScoring(r)} situational={culture} />
    </div>
  );
}
