import { Fragment } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { ensureAcademy } from "@/lib/academy-seed";
import { learnerCourseWhere } from "@/lib/academy-server";
import { asReqs, asSim, programFor, programSims } from "@/lib/academy-program";
import { azDate } from "@/components/academy/ui";
import { startSimAction } from "../../../sim/actions";

const STALE = 2 * 3600_000;

/**
 * Onyx AI Sales Simulator (Course 12): the scenario library with public details only, the person's results,
 * simulations their manager assigned, and the certification target. Start, resume or retry any scenario.
 */
export default async function SimulatorPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ err?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  await ensureAcademy();
  const [{ key }, sp] = await Promise.all([params, searchParams]);
  const program = await programFor(s, key);
  if (!program) notFound();
  // The simulator course decides who can practice: sales simulators are team-only, Culture & Onboarding is for everyone.
  const canOpen = await db.academyCourse.findFirst({ where: { categoryId: program.categoryId, ...learnerCourseWhere(s), guide: { path: ["simulator"], equals: true } }, select: { id: true } });
  if (!canOpen) redirect("/academy");
  const culture = program.key === "culture";
  const [sims, cat] = await Promise.all([programSims(program.categoryId), db.academyCategory.findUnique({ where: { id: program.categoryId }, select: { slug: true } })]);
  if (!sims.length) notFound();
  const ids = sims.map((x) => x.id);
  const [runs, assigned, courses] = await Promise.all([
    db.academyRoleplay.findMany({ where: { userId: s.user.id, kind: "sim", scenarioId: { in: ids } }, orderBy: { createdAt: "desc" }, select: { id: true, scenarioId: true, score: true, passed: true, status: true, endedAt: true, createdAt: true, messages: true } }),
    db.academyCoaching.findMany({ where: { userId: s.user.id, kind: "sim", scenarioId: { in: ids } }, orderBy: { createdAt: "desc" } }),
    db.academyCourse.findMany({ where: { categoryId: program.categoryId }, select: { id: true, title: true } }),
  ]);
  const settings = asSim(program.requirements);
  const passedKeys = new Set(sims.filter((x) => runs.some((r) => r.scenarioId === x.id && r.passed)).map((x) => x.key));
  const courseName = (id: string) => courses.find((c) => c.id === id)?.title.replace(/^\d+\.\s*/, "") ?? "";
  const ret = `/academy/p/${program.key}/simulator`;
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <Link href={`/academy/c/${cat?.slug ?? ""}`} className="text-sm text-violet-700">‹ {program.title}</Link>
      <header className="rounded-3xl bg-gradient-to-br from-violet-800 to-slate-900 p-5 text-white sm:p-7">
        <span className="text-4xl" aria-hidden>🤖</span>
        {culture ? <>
          <h1 className="mt-1 text-2xl font-bold">Onyx Situational Simulator</h1>
          <p className="mt-1 text-white/80">Real situations from the Culture &amp; Onboarding courses. Onyx plays the other person: a teammate, a homeowner, a manager or a new contractor. Say what you would say or do, and why. You&apos;re scored on accuracy, accountability, communication, judgment and teamwork, and you get tips on what to practice next.</p>
          <p className="mt-3 text-sm font-semibold">{passedKeys.size} of {sims.length} passed · pass mark {settings.simPass}{asReqs(program.requirements).simulations ? ` · Ryze Culture Certified needs ${settings.simMin}` : " · practice (not required for the certificate)"}</p>
        </> : <>
          <h1 className="mt-1 text-2xl font-bold">Onyx AI Sales Simulator</h1>
          <p className="mt-1 text-white/80">Demonstrate sales execution in realistic conversations, not memorized scripts. Every homeowner is fictional. When you need management, use <b>Call MOD (simulated)</b>. You&apos;re scored on what you actually do, and a respectful no-sale can still pass.</p>
          <p className="mt-3 text-sm font-semibold">{passedKeys.size} of {sims.length} passed · Elite Closer needs {settings.simMin}{settings.simRequired.length ? `, including ${settings.simRequired.join(", ")}` : ""} (pass mark {settings.simPass})</p>
        </>}
      </header>
      {sp.err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{sp.err}</p>}
      {assigned.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">Assigned by your manager</p>
          <ul className="mt-1 space-y-0.5">{assigned.map((a) => { const x = sims.find((y) => y.id === a.scenarioId); return x ? <li key={a.id}><a href={`#sim-${x.id}`} className="font-medium underline">{x.key} {x.title}</a>{a.dueAt ? ` · due ${azDate(a.dueAt)}` : ""}{runs.some((r) => r.scenarioId === x.id && r.passed && r.createdAt > a.createdAt) ? " ✓" : ""}</li> : null; })}</ul>
        </section>
      )}
      <ul className="space-y-3">
        {sims.map((x, i) => {
          const mine = runs.filter((r) => r.scenarioId === x.id);
          const done = mine.filter((r) => r.endedAt && r.status === "completed");
          const best = done.length ? Math.max(...done.map((r) => r.score ?? 0)) : null;
          const open = mine.find((r) => !r.endedAt);
          const interrupted = open && Date.now() - open.createdAt.getTime() > STALE;
          const req = settings.simRequired.includes(x.key ?? "");
          const maps = Array.isArray(x.mapCourses) ? (x.mapCourses as string[]) : [];
          return (
            <Fragment key={x.id}>
            {x.rubric === "assumptive" && sims[i - 1]?.rubric !== "assumptive" && (
              <li className="pt-3"><h2 className="text-lg font-bold text-slate-900">✨ Course 13: Assumptive Selling simulations</h2>
                <p className="text-sm text-slate-600">Scored on the assumptive selling scorecard (confidence, assumptive language, ownership, future pacing, micro-commitments, closing transitions, customer awareness). Stage exercises don&apos;t need a sale or MOD call.</p></li>
            )}
            <li id={`sim-${x.id}`} className="scroll-mt-20 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-mono font-semibold text-slate-500">{x.key}</span>
                {x.rubric !== "culture" && <span className="rounded-full bg-violet-100 px-2 py-0.5 font-semibold text-violet-800">{x.level}</span>}
                <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">{x.style}</span>
                {x.investment != null && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">${x.investment.toLocaleString("en-US")}</span>}
                {x.stage && <span className="rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-800">Stage exercise</span>}
                {req && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">Required</span>}
                {passedKeys.has(x.key) && <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">✓ Passed</span>}
              </div>
              <p className="mt-1.5 text-lg font-semibold text-slate-900">{x.title}</p>
              {x.rubric === "assumptive" && x.objective && <p className="mt-1 text-sm text-slate-700">{x.objective}</p>}
              {x.rubric === "assumptive" && x.criteria && <p className="mt-1 text-xs font-medium text-violet-800">Focus: {x.criteria}</p>}
              {x.rubric === "culture" ? <p className="mt-1 rounded-xl bg-slate-50 px-3 py-2 text-[15px] text-slate-700">{x.objective}</p>
                : <p className="mt-1 rounded-xl bg-slate-50 px-3 py-2 text-[15px] italic text-slate-700">&ldquo;{x.opening}&rdquo;</p>}
              {maps.length > 0 && <p className="mt-1.5 text-xs text-slate-500">Practices: {maps.map(courseName).filter(Boolean).join(" · ")}</p>}
              <p className="mt-1 text-xs text-slate-500">{done.length ? `${done.length} scored attempt${done.length === 1 ? "" : "s"} · best ${best}` : "Not attempted yet"}{mine.some((r) => r.status === "incomplete") ? " · has incomplete tries" : ""}</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {open ? <Link href={`/academy/sim/${open.id}`} className="rounded-xl bg-violet-700 py-2.5 text-center font-semibold text-white">{interrupted ? "Resume (interrupted)" : "Resume"}</Link>
                  : <form action={startSimAction}><input type="hidden" name="scenarioId" value={x.id} /><input type="hidden" name="ret" value={ret} /><button className="w-full rounded-xl bg-violet-700 py-2.5 font-semibold text-white">{mine.length ? "↻ Retry" : "▶ Start simulation"}</button></form>}
                {done[0] && <Link href={`/academy/sim/${done[0].id}`} className="rounded-xl border border-slate-300 bg-white py-2.5 text-center font-semibold text-slate-800">Last result: {done[0].score} {done[0].passed ? "✓" : ""}</Link>}
              </div>
            </li>
            </Fragment>
          );
        })}
      </ul>
    </div>
  );
}
