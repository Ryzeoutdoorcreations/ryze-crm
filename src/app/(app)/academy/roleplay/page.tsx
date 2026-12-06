import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { SKILLS, type Skill } from "@/lib/academy";
import { ensureAcademy } from "@/lib/academy-seed";
import { audiencesForSession, canManageAcademy } from "@/lib/academy-server";
import { azDate } from "@/components/academy/ui";
import { startRoleplayAction } from "./actions";
import { markPracticedAction } from "../program-actions";

type Scenario = Awaited<ReturnType<typeof db.academyScenario.findMany>>[number];
const lines = (t: string) => t.split("\n").map((l) => l.replace(/^\s*-\s*/, "").trim()).filter(Boolean);

/**
 * Roleplay Center + AI sales practice. Ryze 10-Step Sales Process scenarios (David 2026-12-06) are grouped by sales
 * step, each with its training card (scenario, objective, expected behavior, recommended response, mistakes,
 * evaluation criteria). A rep can run any scenario against the AI homeowner (Haiku plays the customer, Sonnet coaches)
 * or mark it practiced after practicing with a partner or manager. Other practice customers are listed below.
 */
export default async function RoleplayHome({ searchParams }: { searchParams: Promise<{ err?: string; open?: string; ok?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!audiencesForSession(s).includes("team")) redirect("/academy");
  await ensureAcademy();
  const sp = await searchParams;
  const [list, past, practice] = await Promise.all([
    db.academyScenario.findMany({ where: { active: true, kind: "roleplay" }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
    db.academyRoleplay.findMany({ where: { userId: s.user.id }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, focus: true, score: true, createdAt: true, endedAt: true, scenarioId: true } }),
    db.academyPractice.findMany({ where: { userId: s.user.id }, orderBy: { createdAt: "desc" }, select: { scenarioId: true, createdAt: true } }),
  ]);
  const stepIds = [...new Set(list.flatMap((x) => (x.courseId ? [x.courseId] : [])))];
  const steps = stepIds.length ? await db.academyCourse.findMany({ where: { id: { in: stepIds }, status: "published" }, orderBy: { order: "asc" }, select: { id: true, title: true, emoji: true } }) : [];
  const groups = steps.map((c) => ({ ...c, items: list.filter((x) => x.courseId === c.id) }));
  const other = list.filter((x) => !x.courseId || !steps.some((c) => c.id === x.courseId));
  const times = (id: string) => practice.filter((p) => p.scenarioId === id);
  const done = list.filter((x) => x.courseId && times(x.id).length).length, total = list.filter((x) => x.courseId).length;
  const title = (id: string | null) => list.find((x) => x.id === id)?.title ?? "Practice customer";

  const Card = ({ x }: { x: Scenario }) => {
    const t = times(x.id);
    return (
      <details id={`s-${x.id}`} open={sp.open === x.id} className="group scroll-mt-20 rounded-2xl border border-slate-200 bg-white">
        <summary className="flex cursor-pointer list-none items-start gap-3 p-4">
          <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${t.length ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{t.length ? "✓" : "🎭"}</span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-slate-900">{x.title}</span>
            <span className="text-sm text-slate-500">{t.length ? `Practiced ${t.length}× · last ${azDate(t[0].createdAt)}` : "Not practiced yet"}</span>
          </span>
          <span className="text-slate-400 transition group-open:rotate-90">›</span>
        </summary>
        <div className="space-y-3 border-t border-slate-100 p-4 text-[15px] text-slate-800">
          {x.courseId ? (
            <>
              <div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Customer scenario</p><p>{x.title}.</p></div>
              {x.objective && <div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Objective</p><p>{x.objective}</p></div>}
              {x.expected && <div className="rounded-xl border-l-4 border-emerald-600 bg-emerald-50 px-3 py-2"><p className="text-xs font-bold uppercase tracking-wider text-emerald-800">Expected behavior</p><p>{x.expected}</p></div>}
              {x.wordTrack && <div className="rounded-xl border-l-4 border-violet-700 bg-violet-50 px-3 py-2"><p className="text-xs font-bold uppercase tracking-wider text-violet-800">Recommended response</p><p>{x.wordTrack}</p></div>}
              {x.criteria && <div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Evaluation criteria</p><ul className="mt-1 space-y-1 text-sm">{lines(x.criteria).map((c) => <li key={c} className="flex gap-2"><span className="text-emerald-600" aria-hidden>✓</span>{c}</li>)}</ul></div>}
              {x.mistakes && <div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Mistakes to avoid</p><ul className="mt-1 space-y-1 text-sm">{lines(x.mistakes).map((c) => <li key={c} className="flex gap-2"><span className="text-rose-600" aria-hidden>✗</span>{c}</li>)}</ul></div>}
            </>
          ) : <p className="text-sm text-slate-600"><span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">{SKILLS[x.focus as Skill] ?? x.focus}</span> {["", "Easy", "Normal", "Tough"][x.difficulty]} practice customer.</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            {x.aiEnabled && (
              <form action={startRoleplayAction}><input type="hidden" name="scenarioId" value={x.id} />
                <button className="w-full rounded-xl bg-violet-700 py-2.5 font-semibold text-white">🤖 Practice with the AI homeowner</button></form>
            )}
            <form action={markPracticedAction}><input type="hidden" name="scenarioId" value={x.id} /><input type="hidden" name="ret" value={`/academy/roleplay?ok=Marked+practiced&open=${x.id}#s-${x.id}`} />
              <button className="w-full rounded-xl border border-slate-300 bg-white py-2.5 font-semibold text-slate-800">✓ I practiced this with a partner</button></form>
          </div>
        </div>
      </details>
    );
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-6">
      <Link href="/academy" className="text-sm text-violet-700">‹ Ryze Academy</Link>
      <header className="rounded-3xl bg-gradient-to-br from-violet-700 to-fuchsia-600 p-5 text-white sm:p-7">
        <span className="text-4xl" aria-hidden>🎭</span>
        <h1 className="mt-1 text-2xl font-bold">Roleplay Center</h1>
        <p className="mt-1 text-violet-100">Every scenario for each step of the sales process. Open one to see what good looks like, then practice it with a partner or with the AI homeowner. After an AI run, tap <b>End &amp; get coached</b> for your scorecard.</p>
        {total > 0 && <p className="mt-2 text-sm font-semibold">{done} of {total} scenarios practiced</p>}
      </header>
      {sp.err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{sp.err}</p>}
      {sp.ok && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{sp.ok}</p>}
      {groups.length > 0 && (
        <nav className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label="Sales steps">
          {groups.map((g) => <a key={g.id} href={`#step-${g.id}`} className="shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700">{g.emoji} {g.title.replace(/^\d+\.\s*/, "")}</a>)}
        </nav>
      )}
      {groups.map((g) => (
        <section key={g.id} id={`step-${g.id}`} className="scroll-mt-20 space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-slate-900">{g.emoji} {g.title}</h2>
            <Link href={`/academy/course/${g.id}`} className="shrink-0 text-sm font-semibold text-violet-700">Lessons ›</Link>
          </div>
          {g.items.map((x) => <Card key={x.id} x={x} />)}
        </section>
      ))}
      {other.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-slate-900">{groups.length ? "More practice customers" : "Practice customers"}</h2>
          {other.map((x) => <Card key={x.id} x={x} />)}
        </section>
      )}
      {!list.length && <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-500">No practice customers yet.{canManageAcademy(s.user.role.key) && <> <Link href="/academy/manage/scenarios" className="font-semibold text-violet-700">Add one ›</Link></>}</p>}
      {past.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">Your recent AI practice</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {past.map((p) => <li key={p.id}><Link href={`/academy/roleplay/${p.id}`} className="flex justify-between gap-2 px-4 py-2.5"><span className="truncate">{title(p.scenarioId)}</span><span className="shrink-0 text-slate-500">{azDate(p.createdAt)} · {p.endedAt ? (p.score != null ? `${p.score}/100` : "ended") : "in progress"}</span></Link></li>)}
          </ul>
        </section>
      )}
      {canManageAcademy(s.user.role.key) && <Link href="/academy/manage/scenarios" className="block text-center text-sm font-semibold text-violet-700">Edit scenarios ›</Link>}
    </div>
  );
}
